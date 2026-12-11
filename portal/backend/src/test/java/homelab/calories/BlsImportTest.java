package homelab.calories;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.TestPropertySource;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@TestPropertySource(properties = {
        "portal.auth.tenant-id=11111111-1111-1111-1111-111111111111",
        "portal.auth.client-id=22222222-2222-2222-2222-222222222222",
        // own database, the other tests share the default one
        "spring.datasource.url=jdbc:h2:mem:import;MODE=MariaDB;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "portal.calories.bls-file="
})
class BlsImportTest {

    private static final String HEADER = "BLS Code;Lebensmittelbezeichnung;ENERCC Energie [kcal/100g];"
            + "PROT625 Protein [g/100g];FAT Fett [g/100g];CHO Kohlenhydrate [g/100g];SUGAR Zucker [g/100g];"
            + "FIBT Ballaststoffe [g/100g];NACL Salz [g/100g];FASAT Fettsäuren [g/100g]\n";

    @TempDir
    Path tmp;

    @Autowired
    BlsImport bls;

    @Autowired
    FoodRepository foods;

    @Autowired
    FoodSearch search;

    @Test
    void givenChangedFile_whenImportingAgain_thenIdsStayAndVanishedCodesAreDeleted() throws IOException {
        // given
        final Path file = tmp.resolve("bls.csv");
        Files.writeString(file, HEADER + "A1;Apfel roh;58;0,4;0,5;11,7;10,5;2,3;0;0,2\nB1;Birne roh;58;;;;;;;\n");
        bls.importIfChanged(file);
        final long appleId = foods.findBySource(FoodSource.BLS).stream()
                .filter(f -> f.getCode().equals("A1")).findFirst().orElseThrow().getId();
        Files.writeString(file, HEADER + "A1;Apfel roh;60;0,4;0,5;11,7;10,5;2,3;0;0,2\n");

        // when
        bls.importIfChanged(file);
        search.reload();

        // then
        final var all = foods.findBySource(FoodSource.BLS);
        assertThat(all).hasSize(2);
        assertThat(all).filteredOn(f -> f.getCode().equals("A1")).singleElement().satisfies(f -> {
            assertThat(f.getId()).isEqualTo(appleId);
            assertThat(f.getNutrients().kcal()).isEqualTo(60.0);
            assertThat(f.isDeleted()).isFalse();
        });
        assertThat(all).filteredOn(f -> f.getCode().equals("B1")).singleElement()
                .satisfies(f -> assertThat(f.isDeleted()).isTrue());
        assertThat(search.size()).isEqualTo(1);
    }

    @Test
    void givenBrokenFile_whenImporting_thenOldDataStays() throws IOException {
        // given
        final Path good = tmp.resolve("good.csv");
        Files.writeString(good, HEADER + "C1;Mais roh;336;8,7;3,8;62,8;1,4;7,7;0;0,6\n");
        bls.importIfChanged(good);
        final long before = foods.count();
        final Path broken = Files.writeString(tmp.resolve("broken.csv"), "nur;quatsch\n1;2\n");

        // when
        bls.importIfChanged(broken);

        // then
        assertThat(foods.count()).isEqualTo(before);
    }
}
