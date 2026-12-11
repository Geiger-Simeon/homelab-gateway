package homelab.calories;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Imports the BLS file on start when its checksum changed. Foods keep their id per BLS code, codes that vanished
 * are only marked deleted, so diary entries and the recent list keep working.
 */
@Component
public class BlsImport implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(BlsImport.class);

    private final CaloriesProperties properties;
    private final FoodRepository foods;
    private final ImportRepository imports;
    private final FoodSearch search;
    private final TransactionTemplate tx;

    public BlsImport(final CaloriesProperties properties, final FoodRepository foods, final ImportRepository imports,
                     final FoodSearch search, final TransactionTemplate tx) {
        this.properties = properties;
        this.foods = foods;
        this.imports = imports;
        this.search = search;
        this.tx = tx;
    }

    @Override
    public void run(final ApplicationArguments args) {
        final String configured = properties.blsFile();
        if (configured != null && !configured.isBlank()) {
            final Path file = Path.of(configured);
            if (Files.isReadable(file)) {
                importIfChanged(file);
            } else {
                log.warn("BLS file {} not readable, food search only has own foods", file);
            }
        }
        search.reload();
        log.info("food search ready with {} BLS foods", search.size());
    }

    void importIfChanged(final Path file) {
        try {
            final String checksum = sha256(file);
            final String last = imports.findById(FoodSource.BLS).map(ImportRecord::getChecksum).orElse(null);
            if (checksum.equals(last)) {
                return;
            }
            final List<BlsReader.Row> rows = BlsReader.read(file);
            final int count = tx.execute(s -> apply(rows, checksum));
            log.info("imported {} BLS foods from {}", count, file);
        } catch (IOException | RuntimeException e) {
            // a broken file must not keep the portal from starting, the old data stays
            log.error("BLS import from {} failed, keeping the previous data: {}", file, e.getMessage());
        } catch (OutOfMemoryError e) {
            // the rows are garbage after this, a restart loop of the whole portal would be worse
            log.error("BLS import from {} ran out of memory, keeping the previous data", file);
        }
    }

    private int apply(final List<BlsReader.Row> rows, final String checksum) {
        final Map<String, Food> existing = foods.findBySource(FoodSource.BLS).stream()
                .collect(Collectors.toMap(Food::getCode, Function.identity()));
        final Set<String> seen = new HashSet<>();
        final List<Food> changed = new ArrayList<>();
        for (final BlsReader.Row row : rows) {
            if (!seen.add(row.code())) {
                continue;
            }
            final Food food = existing.get(row.code());
            if (food == null) {
                changed.add(new Food(FoodSource.BLS, row.code(), null, row.name(), null, row.nutrients()));
            } else {
                food.update(row.name(), null, row.nutrients());
                changed.add(food);
            }
        }
        for (final Food old : existing.values()) {
            if (!seen.contains(old.getCode())) {
                old.delete();
                changed.add(old);
            }
        }
        foods.saveAll(changed);
        imports.save(new ImportRecord(FoodSource.BLS, checksum, seen.size(), Instant.now()));
        return seen.size();
    }

    private static String sha256(final Path file) throws IOException {
        try {
            final MessageDigest digest = MessageDigest.getInstance("SHA-256");
            try (InputStream in = new DigestInputStream(Files.newInputStream(file), digest)) {
                in.transferTo(OutputStream.nullOutputStream());
            }
            return HexFormat.of().formatHex(digest.digest());
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
