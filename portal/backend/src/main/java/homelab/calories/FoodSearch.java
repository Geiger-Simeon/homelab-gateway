package homelab.calories;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;

/**
 * Search over the BLS foods in memory (about 7,000 rows) plus the user's own foods. BLS names put the
 * base word first ("Hafer Flocken"), so typed compounds ("haferflocken") are matched across words.
 */
@Component
public class FoodSearch {

    // everyday words that the BLS names differently
    private static final Map<String, String> SYNONYMS = Map.of(
            "ei", "huehnerei",
            "eier", "huehnerei",
            "eiweiss", "huehnerei eiklar",
            "magerquark", "speisequark magerstufe",
            "quark", "speisequark",
            "nudeln", "teigwaren",
            "spaghetti", "teigwaren");
    private static final Pattern PREPARED = Pattern.compile("gekocht|gebraten|gegrillt|geduenstet|frittiert|getrocknet|konserve|roh");
    private static final Pattern RAW = Pattern.compile("\\broh\\b");

    private final FoodRepository foods;
    private volatile List<Indexed> bls = List.of();

    public FoodSearch(final FoodRepository foods) {
        this.foods = foods;
    }

    /**
     * Reloads the BLS part, called after an import.
     */
    public void reload() {
        bls = foods.findBySourceAndDeletedFalse(FoodSource.BLS).stream().map(Indexed::new).toList();
    }

    public int size() {
        return bls.size();
    }

    public List<Food> search(final String query, final String owner, final int limit) {
        String n = norm(query);
        if (n.isEmpty()) {
            return List.of();
        }
        n = String.join(" ", java.util.Arrays.stream(n.split(" ")).map(t -> SYNONYMS.getOrDefault(t, t)).toList());
        final String[] tokens = n.split(" ");
        final boolean prepared = PREPARED.matcher(n).find();
        final String compact = n.replace(" ", "");

        final List<Hit> hits = new ArrayList<>();
        for (final Food own : foods.findByOwnerAndDeletedFalseOrderByNameAsc(owner)) {
            final Indexed x = new Indexed(own);
            final double s = score(tokens, x);
            if (s >= 0) {
                hits.add(new Hit(own, s + 4));
            }
        }
        for (final Indexed x : bls) {
            final double s = score(tokens, x);
            if (s >= 0) {
                double bonus = !prepared && x.raw ? 1 : 0;
                if (x.compact.equals(compact) || x.compact.equals(compact + "roh")) {
                    bonus += 4;
                }
                hits.add(new Hit(x.food, s + bonus));
            }
        }
        hits.sort(Comparator.comparingDouble(Hit::score).reversed());
        return hits.stream().limit(limit).map(Hit::food).toList();
    }

    static String norm(final String s) {
        return s == null ? "" : s.toLowerCase(Locale.GERMAN)
                .replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss")
                .replaceAll("[^a-z0-9%]+", " ")
                .trim();
    }

    // every token has to match: whole word 4, word prefix 3 (also across split compounds), substring 1
    private static double score(final String[] tokens, final Indexed x) {
        double s = 0;
        for (final String t : tokens) {
            int best = wordScore(t, x.words);
            if (best == 0 && x.compact.contains(t)) {
                best = 1;
            }
            if (best == 0) {
                return -1;
            }
            s += best;
        }
        // the first word of a BLS name is the food itself, "Apfel roh" beats "Apfelsaft"
        if (x.words.length > 0 && x.words[0].startsWith(tokens[0])) {
            s += 3;
        }
        return s - x.length / 35.0;
    }

    private static int wordScore(final String t, final String[] w) {
        int best = 0;
        for (int j = 0; j < w.length && best < 4; j++) {
            final StringBuilder cat = new StringBuilder();
            for (int k = j; k < w.length && cat.length() < t.length(); k++) {
                cat.append(w[k]);
                final String c = cat.toString();
                if (c.equals(t)) {
                    best = 4;
                    break;
                }
                if (c.startsWith(t)) {
                    best = Math.max(best, 3);
                } else if (!t.startsWith(c)) {
                    break;
                }
            }
        }
        // plural and inflection: "heidelbeeren" finds "Heidelbeere"
        if (best < 3) {
            for (final String x : w) {
                if (x.length() >= 4 && t.startsWith(x) && t.length() - x.length() <= 2) {
                    return 3;
                }
            }
        }
        return best;
    }

    private record Hit(Food food, double score) {
    }

    private static final class Indexed {
        final Food food;
        final String[] words;
        final String compact;
        final int length;
        final boolean raw;

        Indexed(final Food food) {
            this.food = food;
            final String n = norm(food.getName());
            this.words = n.isEmpty() ? new String[0] : n.split(" ");
            this.compact = n.replace(" ", "");
            this.length = food.getName().length();
            this.raw = RAW.matcher(n).find();
        }
    }
}
