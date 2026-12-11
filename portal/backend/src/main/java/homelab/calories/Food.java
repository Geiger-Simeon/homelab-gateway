package homelab.calories;

import jakarta.persistence.Embedded;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "cal_food")
public class Food {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Enumerated(EnumType.STRING)
    private FoodSource source;

    private String code;

    private String owner;

    private String name;

    private String barcode;

    @Embedded
    private Nutrients nutrients;

    private boolean deleted;

    protected Food() {
    }

    public Food(final FoodSource source, final String code, final String owner, final String name,
                final String barcode, final Nutrients nutrients) {
        this.source = source;
        this.code = code;
        this.owner = owner;
        this.name = name;
        this.barcode = barcode;
        this.nutrients = nutrients;
    }

    public Long getId() {
        return id;
    }

    public FoodSource getSource() {
        return source;
    }

    public String getCode() {
        return code;
    }

    public String getOwner() {
        return owner;
    }

    public String getName() {
        return name;
    }

    public String getBarcode() {
        return barcode;
    }

    public Nutrients getNutrients() {
        return nutrients == null ? Nutrients.EMPTY : nutrients;
    }

    public boolean isDeleted() {
        return deleted;
    }

    public boolean visibleTo(final String user) {
        return !deleted && (source == FoodSource.BLS || user.equals(owner));
    }

    void update(final String name, final String barcode, final Nutrients nutrients) {
        this.name = name;
        this.barcode = barcode;
        this.nutrients = nutrients;
        this.deleted = false;
    }

    void delete() {
        this.deleted = true;
    }
}
