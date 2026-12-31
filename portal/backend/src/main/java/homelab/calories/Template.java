package homelab.calories;

import java.util.ArrayList;
import java.util.List;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OrderColumn;
import jakarta.persistence.Table;

/**
 * A saved meal, e.g. the usual breakfast, added to a day in one go.
 */
@Entity
@Table(name = "cal_template")
public class Template {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String owner;

    private String name;

    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "cal_template_item", joinColumns = @JoinColumn(name = "template_id"))
    @OrderColumn(name = "item_order")
    private List<Portion> items = new ArrayList<>();

    protected Template() {
    }

    public Template(final String owner, final String name, final List<Portion> items) {
        this.owner = owner;
        this.name = name;
        this.items = new ArrayList<>(items);
    }

    public Long getId() {
        return id;
    }

    public String getOwner() {
        return owner;
    }

    public String getName() {
        return name;
    }

    public List<Portion> getItems() {
        return List.copyOf(items);
    }
}
