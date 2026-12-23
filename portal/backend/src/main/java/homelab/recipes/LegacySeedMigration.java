package homelab.recipes;

import org.flywaydb.core.api.MigrationVersion;
import org.flywaydb.core.api.migration.Context;
import org.flywaydb.core.api.migration.JavaMigration;
import org.springframework.stereotype.Component;

/**
 * The first seed ran here before V1_4 changed the schema; it moved to {@link RecipeSeedMigration} (1.5).
 * Stays as an empty step so databases that already applied 1.2 still validate.
 */
@Component
public class LegacySeedMigration implements JavaMigration {

    @Override
    public MigrationVersion getVersion() {
        return MigrationVersion.fromVersion("1.2");
    }

    @Override
    public String getDescription() {
        return "seed recipes";
    }

    @Override
    public Integer getChecksum() {
        return null;
    }

    @Override
    public boolean canExecuteInTransaction() {
        return true;
    }

    @Override
    public void migrate(final Context context) {
        // nothing, see RecipeSeedMigration
    }
}
