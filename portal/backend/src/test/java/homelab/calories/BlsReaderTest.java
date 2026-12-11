package homelab.calories;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class BlsReaderTest {

    private static final String HEADER = "BLS Code;Lebensmittelbezeichnung;Food name;"
            + "ENERCC Energie (immer berechnet) [kcal/100g];ENERCC Datenherkunft;ENERCC Referenz;"
            + "PROT625 Protein (Nx6,25) [g/100g];FAT Fett [g/100g];CHO Kohlenhydrate, verfügbar [g/100g];"
            + "SUGAR Zucker, gesamt [g/100g];FIBT Ballaststoffe, gesamt [g/100g];"
            + "NACL Salz (Natriumchlorid) [g/100g];FASAT Fettsäuren, gesättigt, gesamt [g/100g]";

    @TempDir
    Path tmp;

    @Test
    void givenSemicolonCsvWithGermanDecimals_whenReading_thenValuesPer100g() throws IOException {
        // given
        final Path file = Files.writeString(tmp.resolve("bls.csv"), "﻿" + HEADER + "\n"
                + "C133000;Hafer Flocken;Oat flakes;348;berechnet;x;13,2;6,7;53,3;0,7;11;0;1,3\n");

        // when
        final List<BlsReader.Row> rows = BlsReader.read(file);

        // then
        assertThat(rows).singleElement().satisfies(r -> {
            assertThat(r.code()).isEqualTo("C133000");
            assertThat(r.name()).isEqualTo("Hafer Flocken");
            assertThat(r.nutrients()).isEqualTo(new Nutrients(348.0, 13.2, 6.7, 53.3, 0.7, 11.0, 0.0, 1.3));
        });
    }

    @Test
    void givenQuotedCommaCsv_whenReading_thenNameWithCommaStaysWhole() throws IOException {
        // given
        final String header = HEADER.replace("Protein (Nx6,25)", "Protein (Nx6.25)").replace("verfügbar", "verfuegbar")
                .replace(",", "").replace(';', ',');
        final Path file = Files.writeString(tmp.resolve("bls.csv"), header + "\r\n"
                + "C352000,\"Reis poliert, roh\",Rice,351,,,7.9,0.6,77.1,0.3,2.5,0,0.1\r\n");

        // when
        final List<BlsReader.Row> rows = BlsReader.read(file);

        // then
        assertThat(rows).singleElement().satisfies(r -> {
            assertThat(r.name()).isEqualTo("Reis poliert, roh");
            assertThat(r.nutrients().kcal()).isEqualTo(351.0);
        });
    }

    @ParameterizedTest(name = "\"{0}\"")
    @CsvSource(delimiter = '|', nullValues = "null", textBlock = """
            -      | null
            ''     | null
            TR     | 0.0
            <LOQ   | 0.0
            <LOD   | 0.0
            1,5    | 1.5
            12.25  | 12.25
            """)
    void givenCellText_whenParsingValue_thenMarkersAreMapped(final String raw, final Double expected) {
        // given: raw cell text from the row

        // when
        final Double value = BlsReader.value(raw);

        // then
        assertThat(value).isEqualTo(expected);
    }

    @Test
    void givenXlsxWithSharedStrings_whenReading_thenRowsAreFound() throws IOException {
        // given
        final Path file = tmp.resolve("bls.xlsx");
        writeXlsx(file);

        // when
        final List<BlsReader.Row> rows = BlsReader.read(file);

        // then
        assertThat(rows).singleElement().satisfies(r -> {
            assertThat(r.code()).isEqualTo("F110100");
            assertThat(r.name()).isEqualTo("Apfel roh");
            assertThat(r.nutrients().kcal()).isEqualTo(58.0);
            assertThat(r.nutrients().fat()).isNull();
            assertThat(r.nutrients().saturatedFat()).isEqualTo(0.2);
        });
    }

    @Test
    void givenNoValueColumn_whenReading_thenError() throws IOException {
        // given
        final Path file = Files.writeString(tmp.resolve("bls.csv"), "BLS Code;Lebensmittelbezeichnung\nX;Y\n");

        // when / then
        assertThatThrownBy(() -> BlsReader.read(file)).isInstanceOf(IllegalArgumentException.class);
    }

    @ParameterizedTest(name = "{0}")
    @CsvSource({"A1, 0", "Z9, 25", "AB12, 27"})
    void givenCellReference_whenGettingColumn_thenZeroBased(final String reference, final int expected) {
        // given: a cell reference as written in the sheet xml

        // when
        final int column = BlsReader.column(reference);

        // then
        assertThat(column).isEqualTo(expected);
    }

    @Test
    void givenInfoSheetInFront_whenReadingXlsx_thenTheSheetWithTheHeaderIsUsed() throws IOException {
        // given
        final Path file = tmp.resolve("bls.xlsx");
        zip(file, Map.of(
                "xl/sharedStrings.xml", sharedStrings(),
                "xl/worksheets/sheet1.xml", "<worksheet><sheetData><row r=\"1\"><c r=\"A1\" t=\"inlineStr\">"
                        + "<is><t>Lizenz CC BY 4.0</t></is></c></row></sheetData></worksheet>",
                "xl/worksheets/sheet2.xml", sheet(true)));

        // when
        final List<BlsReader.Row> rows = BlsReader.read(file);

        // then
        assertThat(rows).singleElement().satisfies(r -> assertThat(r.code()).isEqualTo("F110100"));
    }

    @Test
    void givenCellsWithoutReference_whenReadingXlsx_thenColumnsFollowEachOther() throws IOException {
        // given
        final Path file = tmp.resolve("bls.xlsx");
        zip(file, Map.of("xl/sharedStrings.xml", sharedStrings(), "xl/worksheets/sheet1.xml", sheet(false)));

        // when
        final List<BlsReader.Row> rows = BlsReader.read(file);

        // then
        assertThat(rows).singleElement().satisfies(r -> {
            assertThat(r.name()).isEqualTo("Apfel roh");
            assertThat(r.nutrients().kcal()).isEqualTo(58.0);
        });
    }

    @Test
    void givenXlsxWithDoctype_whenReading_thenRejected() throws IOException {
        // given
        final Path file = tmp.resolve("bls.xlsx");
        zip(file, Map.of("xl/worksheets/sheet1.xml", "<?xml version=\"1.0\"?><!DOCTYPE x [<!ENTITY e SYSTEM "
                + "\"file:///etc/passwd\">]><worksheet><sheetData><row><c t=\"inlineStr\"><is><t>&e;</t></is></c>"
                + "</row></sheetData></worksheet>"));

        // when / then
        assertThatThrownBy(() -> BlsReader.read(file)).isInstanceOf(IOException.class);
    }

    // minimal workbook: one sheet, header and values as shared strings, numbers inline
    private static void writeXlsx(final Path file) throws IOException {
        zip(file, Map.of("xl/sharedStrings.xml", sharedStrings(), "xl/worksheets/sheet1.xml", sheet(true)));
    }

    private static String sharedStrings() {
        final StringBuilder shared = new StringBuilder("<sst xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\">");
        for (final String h : HEADER.split(";")) {
            shared.append("<si><t>").append(h.replace("<", "&lt;")).append("</t></si>");
        }
        shared.append("<si><r><t>Apfel </t></r><r><t>roh</t></r></si>");
        shared.append("<si><t>-</t></si>");
        shared.append("<si><t>F110100</t></si></sst>");
        return shared.toString();
    }

    // refs false writes every cell of the data row, without "r", in column order
    private static String sheet(final boolean refs) {
        final int columns = HEADER.split(";").length;
        final int name = columns;
        final int dash = columns + 1;
        final int code = columns + 2;
        final StringBuilder sheet = new StringBuilder("<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><sheetData>");
        sheet.append("<row r=\"1\">");
        for (int i = 0; i < columns; i++) {
            sheet.append("<c r=\"").append(col(i)).append("1\" t=\"s\"><v>").append(i).append("</v></c>");
        }
        if (refs) {
            sheet.append("</row><row r=\"2\">")
                    .append("<c r=\"A2\" t=\"s\"><v>").append(code).append("</v></c>")
                    .append("<c r=\"B2\" t=\"s\"><v>").append(name).append("</v></c>")
                    .append("<c r=\"D2\"><v>58</v></c>")
                    .append("<c r=\"G2\"><v>0.4</v></c>")
                    .append("<c r=\"H2\" t=\"s\"><v>").append(dash).append("</v></c>")
                    .append("<c r=\"I2\"><v>11.7</v></c>")
                    .append("<c r=\"M2\"><v>0.2</v></c>");
        } else {
            sheet.append("</row><row>")
                    .append("<c t=\"s\"><v>").append(code).append("</v></c>")
                    .append("<c t=\"s\"><v>").append(name).append("</v></c>")
                    .append("<c/>")
                    .append("<c><v>58</v></c>");
        }
        return sheet.append("</row></sheetData></worksheet>").toString();
    }

    private static void zip(final Path file, final Map<String, String> entries) throws IOException {
        try (OutputStream out = Files.newOutputStream(file); ZipOutputStream zip = new ZipOutputStream(out)) {
            for (final Map.Entry<String, String> e : entries.entrySet()) {
                zip.putNextEntry(new ZipEntry(e.getKey()));
                zip.write(e.getValue().getBytes(StandardCharsets.UTF_8));
                zip.closeEntry();
            }
        }
    }

    private static String col(final int i) {
        return i < 26 ? String.valueOf((char) ('A' + i)) : "A" + (char) ('A' + i - 26);
    }
}
