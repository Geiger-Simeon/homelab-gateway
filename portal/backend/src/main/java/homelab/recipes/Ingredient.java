package homelab.recipes;

import java.math.BigDecimal;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * One line of the ingredient list. Groups ("Marinade", "Sauce") are stored flat as {@code groupName}
 * on each line, the order column keeps them together.
 */
@Embeddable
public class Ingredient {

    @Column(name = "group_name", length = 60)
    private String groupName;

    @Column(precision = 10, scale = 2)
    private BigDecimal amount;

    @Column(name = "amount_max", precision = 10, scale = 2)
    private BigDecimal amountMax;

    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(length = 20)
    private Unit unit;

    @Column(nullable = false, length = 120)
    private String name;

    @Column(length = 120)
    private String note;

    @Column(nullable = false)
    private boolean scalable = true;

    // usually at home, unticked when added to the shopping list
    @Column(nullable = false)
    private boolean pantry;

    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "shop_category", length = 20)
    private ShopCategory shopCategory;

    protected Ingredient() {
    }

    public Ingredient(final String groupName, final BigDecimal amount, final BigDecimal amountMax, final Unit unit,
                      final String name, final String note, final boolean scalable, final boolean pantry,
                      final ShopCategory shopCategory) {
        this.groupName = groupName;
        this.amount = amount;
        this.amountMax = amountMax;
        this.unit = unit;
        this.name = name;
        this.note = note;
        this.scalable = scalable;
        this.pantry = pantry;
        this.shopCategory = shopCategory;
    }

    public String groupName() {
        return groupName;
    }

    public BigDecimal amount() {
        return amount;
    }

    public BigDecimal amountMax() {
        return amountMax;
    }

    public Unit unit() {
        return unit;
    }

    public String name() {
        return name;
    }

    public String note() {
        return note;
    }

    public boolean scalable() {
        return scalable;
    }

    public boolean pantry() {
        return pantry;
    }

    public ShopCategory shopCategory() {
        return shopCategory;
    }
}
