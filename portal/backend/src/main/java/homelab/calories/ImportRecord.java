package homelab.calories;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "cal_import")
public class ImportRecord {

    @Id
    @Enumerated(EnumType.STRING)
    private FoodSource source;

    private String checksum;

    @Column(name = "food_count")
    private int foodCount;

    @Column(name = "imported_at")
    private Instant importedAt;

    protected ImportRecord() {
    }

    public ImportRecord(final FoodSource source, final String checksum, final int foodCount, final Instant importedAt) {
        this.source = source;
        this.checksum = checksum;
        this.foodCount = foodCount;
        this.importedAt = importedAt;
    }

    public String getChecksum() {
        return checksum;
    }
}
