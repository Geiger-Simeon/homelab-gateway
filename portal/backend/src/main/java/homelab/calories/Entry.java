package homelab.calories;

import java.time.Instant;
import java.time.LocalDate;

import jakarta.persistence.Column;
import jakarta.persistence.Embedded;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * One diary line. Name and nutrients are copied when it is added.
 */
@Entity
@Table(name = "cal_entry")
public class Entry {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String owner;

    @Column(name = "entry_date")
    private LocalDate date;

    @Enumerated(EnumType.STRING)
    private Meal meal;

    @Enumerated(EnumType.STRING)
    private EntryKind kind;

    private String ref;

    private String name;

    private double amount;

    @Enumerated(EnumType.STRING)
    private Unit unit;

    @Embedded
    private Nutrients nutrients;

    @Column(name = "created_at")
    private Instant createdAt;

    protected Entry() {
    }

    public Entry(final String owner, final LocalDate date, final Meal meal, final Portion portion,
                 final Instant createdAt) {
        this.owner = owner;
        this.date = date;
        this.meal = meal;
        this.kind = portion.kind();
        this.ref = portion.ref();
        this.name = portion.name();
        this.amount = portion.amount();
        this.unit = portion.unit();
        this.nutrients = portion.nutrients();
        this.createdAt = createdAt;
    }

    public Long getId() {
        return id;
    }

    public String getOwner() {
        return owner;
    }

    public LocalDate getDate() {
        return date;
    }

    public Meal getMeal() {
        return meal;
    }

    public Portion portion() {
        return new Portion(kind, ref, name, amount, unit, nutrients == null ? Nutrients.EMPTY : nutrients);
    }

    void change(final double amount, final Meal meal) {
        this.amount = amount;
        this.meal = meal;
    }
}
