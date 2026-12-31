package homelab.calories;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * Daily targets, null means no target.
 */
@Entity
@Table(name = "cal_goals")
public class Goals {

    @Id
    private String owner;

    private Integer kcal;

    private Integer protein;

    private Integer fat;

    private Integer carbs;

    protected Goals() {
    }

    public Goals(final String owner) {
        this.owner = owner;
    }

    public GoalsView view() {
        return new GoalsView(kcal, protein, fat, carbs);
    }

    void set(final GoalsView v) {
        this.kcal = v.kcal();
        this.protein = v.protein();
        this.fat = v.fat();
        this.carbs = v.carbs();
    }
}
