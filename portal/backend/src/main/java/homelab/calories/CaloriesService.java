package homelab.calories;

import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;

import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

/**
 * Diary, own foods, saved meals and goals, always scoped to one user (Entra object id).
 */
@Service
@Transactional
public class CaloriesService {

    private static final int MAX_QUERY = 100;

    static final int MAX_RANGE_DAYS = 92;
    private static final int RECENT = 12;

    private final FoodRepository foods;
    private final EntryRepository entries;
    private final TemplateRepository templates;
    private final GoalsRepository goals;
    private final FoodSearch search;

    public CaloriesService(final FoodRepository foods, final EntryRepository entries,
                           final TemplateRepository templates, final GoalsRepository goals,
                           final FoodSearch search) {
        this.foods = foods;
        this.entries = entries;
        this.templates = templates;
        this.goals = goals;
        this.search = search;
    }

    @Transactional(readOnly = true)
    public DayView day(final String owner, final LocalDate date) {
        final List<Entry> list = entries.findByOwnerAndDateOrderByCreatedAtAsc(owner, date);
        Nutrients total = Nutrients.EMPTY;
        int withoutKcal = 0;
        for (final Entry e : list) {
            final Nutrients n = e.portion().total();
            total = total.plus(n);
            if (n.kcal() == null) {
                withoutKcal++;
            }
        }
        return new DayView(date, goals(owner), total.rounded(), withoutKcal,
                list.stream().map(EntryView::of).toList());
    }

    @Transactional(readOnly = true)
    public List<DaySummary> range(final String owner, final LocalDate from, final LocalDate to) {
        if (to.isBefore(from) || ChronoUnit.DAYS.between(from, to) >= MAX_RANGE_DAYS) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "range");
        }
        final Map<LocalDate, List<Entry>> byDay = new TreeMap<>();
        for (LocalDate d = from; !d.isAfter(to); d = d.plusDays(1)) {
            byDay.put(d, new ArrayList<>());
        }
        entries.findByOwnerAndDateBetween(owner, from, to).forEach(e -> byDay.get(e.getDate()).add(e));
        return byDay.entrySet().stream().map(d -> {
            Nutrients sum = Nutrients.EMPTY;
            for (final Entry e : d.getValue()) {
                sum = sum.plus(e.portion().total());
            }
            sum = sum.rounded();
            return new DaySummary(d.getKey(), d.getValue().size(), sum.kcal(), sum.protein());
        }).toList();
    }

    public EntryView add(final String owner, final NewEntry in) {
        final Portion portion = switch (in.kind()) {
            case FOOD -> {
                final Food food = visibleFood(owner, in.ref());
                yield new Portion(EntryKind.FOOD, String.valueOf(food.getId()), food.getName(), in.amount(),
                        Unit.GRAM, food.getNutrients());
            }
            case RECIPE -> {
                if (in.name() == null || in.name().isBlank()) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "name");
                }
                yield new Portion(EntryKind.RECIPE, in.ref(), in.name().trim(), in.amount(), Unit.PORTION,
                        in.nutrients() == null ? Nutrients.EMPTY : in.nutrients());
            }
        };
        return EntryView.of(entries.save(new Entry(owner, in.date(), in.meal(), portion, Instant.now())));
    }

    public EntryView change(final String owner, final long id, final EntryChange in) {
        final Entry e = ownEntry(owner, id);
        e.change(in.amount(), in.meal());
        return EntryView.of(e);
    }

    public void delete(final String owner, final long id) {
        entries.delete(ownEntry(owner, id));
    }

    @Transactional(readOnly = true)
    public List<PickView> searchFoods(final String owner, final String query) {
        final String digits = query == null ? "" : query.trim();
        if (digits.matches("\\d{8,14}")) {
            return foods.findFirstByOwnerAndBarcodeAndDeletedFalse(owner, digits).map(PickView::of).stream().toList();
        }
        // every word is scored against every food, a pasted text would cost seconds of cpu on the pi
        final String limited = digits.length() > MAX_QUERY ? digits.substring(0, MAX_QUERY) : digits;
        return search.search(limited, owner, 40).stream().map(PickView::of).toList();
    }

    /**
     * Last used foods and recipes, newest first, each once.
     */
    @Transactional(readOnly = true)
    public List<PickView> recent(final String owner) {
        final Map<String, PickView> out = new LinkedHashMap<>();
        for (final Entry e : entries.findByOwnerOrderByCreatedAtDesc(owner, PageRequest.of(0, 100))) {
            final Portion p = e.portion();
            final String key = p.kind() + ":" + p.ref();
            if (out.containsKey(key)) {
                continue;
            }
            if (p.kind() == EntryKind.FOOD) {
                // current values of the food, it may have been edited
                foodById(p.ref()).filter(f -> f.visibleTo(owner)).ifPresent(f -> out.put(key, PickView.of(f)));
            } else {
                out.put(key, PickView.of(p));
            }
            if (out.size() == RECENT) {
                break;
            }
        }
        return List.copyOf(out.values());
    }

    @Transactional(readOnly = true)
    public List<PickView> ownFoods(final String owner) {
        return foods.findByOwnerAndDeletedFalseOrderByNameAsc(owner).stream().map(PickView::of).toList();
    }

    public PickView createFood(final String owner, final FoodInput in) {
        checkBarcodeFree(owner, in.barcode(), null);
        final Food f = foods.save(new Food(FoodSource.CUSTOM, null, owner, in.name().trim(), in.barcode(),
                in.nutrients()));
        return PickView.of(f);
    }

    public PickView updateFood(final String owner, final long id, final FoodInput in) {
        final Food f = ownFood(owner, id);
        checkBarcodeFree(owner, in.barcode(), f.getId());
        f.update(in.name().trim(), in.barcode(), in.nutrients());
        return PickView.of(f);
    }

    public void deleteFood(final String owner, final long id) {
        // kept as deleted, entries only hold a copy anyway
        ownFood(owner, id).delete();
    }

    @Transactional(readOnly = true)
    public List<TemplateView> templates(final String owner) {
        return templates.findByOwnerOrderByNameAsc(owner).stream().map(TemplateView::of).toList();
    }

    public TemplateView saveTemplate(final String owner, final NewTemplate in) {
        final List<Portion> items = entries.findByOwnerAndDateAndMealOrderByCreatedAtAsc(owner, in.date(), in.meal())
                .stream().map(Entry::portion).toList();
        if (items.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "empty meal");
        }
        return TemplateView.of(templates.save(new Template(owner, in.name().trim(), items)));
    }

    public List<EntryView> applyTemplate(final String owner, final long id, final ApplyTemplate in) {
        final Template t = templates.findById(id).filter(x -> x.getOwner().equals(owner))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        return t.getItems().stream()
                .map(p -> entries.save(new Entry(owner, in.date(), in.meal(), p, Instant.now())))
                .map(EntryView::of)
                .toList();
    }

    public void deleteTemplate(final String owner, final long id) {
        templates.findById(id).filter(x -> x.getOwner().equals(owner)).ifPresent(templates::delete);
    }

    @Transactional(readOnly = true)
    public GoalsView goals(final String owner) {
        return goals.findById(owner).map(Goals::view).orElse(new GoalsView(null, null, null, null));
    }

    public GoalsView setGoals(final String owner, final GoalsView in) {
        final Goals g = goals.findById(owner).orElseGet(() -> new Goals(owner));
        g.set(in);
        return goals.save(g).view();
    }

    private Optional<Food> foodById(final String ref) {
        try {
            return foods.findById(Long.parseLong(ref));
        } catch (NumberFormatException e) {
            return Optional.empty();
        }
    }

    private Food visibleFood(final String owner, final String ref) {
        return foodById(ref).filter(f -> f.visibleTo(owner))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "food"));
    }

    private Food ownFood(final String owner, final long id) {
        return foods.findById(id)
                .filter(f -> f.getSource() == FoodSource.CUSTOM && owner.equals(f.getOwner()) && !f.isDeleted())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    private Entry ownEntry(final String owner, final long id) {
        return entries.findById(id).filter(e -> e.getOwner().equals(owner))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    private void checkBarcodeFree(final String owner, final String barcode, final Long self) {
        if (barcode == null) {
            return;
        }
        foods.findFirstByOwnerAndBarcodeAndDeletedFalse(owner, barcode)
                .filter(f -> !f.getId().equals(self))
                .ifPresent(f -> {
                    throw new ResponseStatusException(HttpStatus.CONFLICT, "barcode");
                });
    }
}
