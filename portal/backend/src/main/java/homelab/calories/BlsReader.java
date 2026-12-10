package homelab.calories;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamReader;

/**
 * Reads the BLS 4.0 data file as published by the Max Rubner-Institut (xlsx) or saved as csv. Columns are
 * found by their header: "BLS Code", "Lebensmittelbezeichnung" and the nutrient value columns, which start with
 * the component code ("ENERCC Energie ... [kcal/100g]"). The "Datenherkunft" and "Referenz" columns next to them
 * are skipped. No Apache POI, an xlsx is a zip with XML inside.
 */
final class BlsReader {

    record Row(String code, String name, Nutrients nutrients) {
    }

    // order matches the Nutrients record
    private static final String[] CODES = {"ENERCC", "PROT625", "FAT", "CHO", "SUGAR", "FIBT", "NACL", "FASAT"};
    private static final String CODE_HEADER = "BLS Code";
    private static final String NAME_HEADER = "Lebensmittelbezeichnung";

    private BlsReader() {
    }

    static List<Row> read(final Path file) throws IOException {
        final String name = file.getFileName().toString().toLowerCase(Locale.ROOT);
        final List<List<String>> table = name.endsWith(".xlsx") ? readXlsx(file) : readCsv(file);
        return toRows(table);
    }

    static List<Row> toRows(final List<List<String>> table) {
        int headerRow = -1;
        for (int i = 0; i < table.size() && headerRow < 0; i++) {
            if (table.get(i).stream().anyMatch(c -> CODE_HEADER.equalsIgnoreCase(c.trim()))) {
                headerRow = i;
            }
        }
        if (headerRow < 0) {
            throw new IllegalArgumentException("no header row with '" + CODE_HEADER + "'");
        }
        final List<String> header = table.get(headerRow);
        final int code = indexOf(header, CODE_HEADER);
        final int name = indexOf(header, NAME_HEADER);
        final int[] values = new int[CODES.length];
        for (int i = 0; i < CODES.length; i++) {
            values[i] = valueColumn(header, CODES[i]);
        }

        final List<Row> rows = new ArrayList<>();
        for (int r = headerRow + 1; r < table.size(); r++) {
            final List<String> row = table.get(r);
            final String c = cell(row, code).trim();
            final String n = cell(row, name).trim();
            if (c.isEmpty() || n.isEmpty()) {
                continue;
            }
            final Double[] v = new Double[CODES.length];
            for (int i = 0; i < CODES.length; i++) {
                v[i] = value(cell(row, values[i]));
            }
            rows.add(new Row(c, n, new Nutrients(v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7])));
        }
        return rows;
    }

    private static int indexOf(final List<String> header, final String wanted) {
        for (int i = 0; i < header.size(); i++) {
            if (header.get(i).trim().equalsIgnoreCase(wanted)) {
                return i;
            }
        }
        throw new IllegalArgumentException("column '" + wanted + "' missing");
    }

    private static int valueColumn(final List<String> header, final String code) {
        for (int i = 0; i < header.size(); i++) {
            final String h = header.get(i).trim();
            if (h.startsWith(code + " ") && h.contains("[") && !h.contains("Datenherkunft") && !h.contains("Referenz")) {
                return i;
            }
        }
        throw new IllegalArgumentException("value column for " + code + " missing");
    }

    private static String cell(final List<String> row, final int i) {
        return i < row.size() && row.get(i) != null ? row.get(i) : "";
    }

    /**
     * "-" is unknown (null). Traces and values below the detection limit count as 0.
     */
    static Double value(final String raw) {
        final String s = raw.trim();
        if (s.isEmpty() || s.equals("-")) {
            return null;
        }
        final String upper = s.toUpperCase(Locale.ROOT);
        if (upper.equals("TR") || upper.startsWith("<LOQ") || upper.startsWith("<LOD")) {
            return 0.0;
        }
        try {
            return Double.parseDouble(s.replace(',', '.'));
        } catch (NumberFormatException e) {
            return null;
        }
    }

    // csv

    static List<List<String>> readCsv(final Path file) throws IOException {
        final List<List<String>> table = new ArrayList<>();
        try (BufferedReader in = Files.newBufferedReader(file, StandardCharsets.UTF_8)) {
            final StringBuilder all = new StringBuilder();
            final char[] buf = new char[8192];
            int n;
            while ((n = in.read(buf)) > 0) {
                all.append(buf, 0, n);
            }
            String text = all.toString();
            if (text.startsWith("﻿")) {
                text = text.substring(1);
            }
            final int eol = text.indexOf('\n');
            final String first = eol < 0 ? text : text.substring(0, eol);
            final char sep = count(first, ';') >= count(first, ',') ? ';' : ',';
            parseCsv(text, sep, table);
        }
        return table;
    }

    private static int count(final String s, final char c) {
        return (int) s.chars().filter(x -> x == c).count();
    }

    private static void parseCsv(final String text, final char sep, final List<List<String>> table) {
        List<String> row = new ArrayList<>();
        final StringBuilder cell = new StringBuilder();
        boolean quoted = false;
        for (int i = 0; i < text.length(); i++) {
            final char ch = text.charAt(i);
            if (quoted) {
                if (ch == '"' && i + 1 < text.length() && text.charAt(i + 1) == '"') {
                    cell.append('"');
                    i++;
                } else if (ch == '"') {
                    quoted = false;
                } else {
                    cell.append(ch);
                }
            } else if (ch == '"') {
                quoted = true;
            } else if (ch == sep) {
                row.add(cell.toString());
                cell.setLength(0);
            } else if (ch == '\n') {
                row.add(cell.toString());
                cell.setLength(0);
                table.add(row);
                row = new ArrayList<>();
            } else if (ch != '\r') {
                cell.append(ch);
            }
        }
        if (!cell.isEmpty() || !row.isEmpty()) {
            row.add(cell.toString());
            table.add(row);
        }
    }

    // xlsx

    static List<List<String>> readXlsx(final Path file) throws IOException {
        try (ZipFile zip = new ZipFile(file.toFile())) {
            final List<String> shared = sharedStrings(zip);
            final ZipEntry sheet = firstSheet(zip);
            try (InputStream in = zip.getInputStream(sheet)) {
                return sheetRows(in, shared);
            }
        } catch (XMLStreamException e) {
            throw new IOException("invalid xlsx: " + e.getMessage(), e);
        }
    }

    private static XMLStreamReader xml(final InputStream in) throws XMLStreamException {
        final XMLInputFactory f = XMLInputFactory.newFactory();
        f.setProperty(XMLInputFactory.SUPPORT_DTD, false);
        f.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
        return f.createXMLStreamReader(in);
    }

    private static List<String> sharedStrings(final ZipFile zip) throws IOException, XMLStreamException {
        final List<String> out = new ArrayList<>();
        final ZipEntry e = zip.getEntry("xl/sharedStrings.xml");
        if (e == null) {
            return out;
        }
        try (InputStream in = zip.getInputStream(e)) {
            final XMLStreamReader r = xml(in);
            StringBuilder current = null;
            boolean inPhonetic = false;
            while (r.hasNext()) {
                final int ev = r.next();
                if (ev == XMLStreamConstants.START_ELEMENT) {
                    switch (r.getLocalName()) {
                        case "si" -> current = new StringBuilder();
                        case "rPh" -> inPhonetic = true;
                        case "t" -> {
                            final String t = r.getElementText();
                            if (current != null && !inPhonetic) {
                                current.append(t);
                            }
                        }
                        default -> { }
                    }
                } else if (ev == XMLStreamConstants.END_ELEMENT) {
                    if (r.getLocalName().equals("si") && current != null) {
                        out.add(current.toString());
                        current = null;
                    } else if (r.getLocalName().equals("rPh")) {
                        inPhonetic = false;
                    }
                }
            }
        }
        return out;
    }

    private static ZipEntry firstSheet(final ZipFile zip) throws IOException {
        final ZipEntry first = zip.getEntry("xl/worksheets/sheet1.xml");
        if (first != null) {
            return first;
        }
        return zip.stream()
                .filter(z -> z.getName().matches("xl/worksheets/sheet\\d+\\.xml"))
                .findFirst()
                .orElseThrow(() -> new IOException("no worksheet in xlsx"));
    }

    private static List<List<String>> sheetRows(final InputStream in, final List<String> shared)
            throws XMLStreamException {
        final List<List<String>> rows = new ArrayList<>();
        final XMLStreamReader r = xml(in);
        Map<Integer, String> row = null;
        String ref = null;
        String type = null;
        String value = null;
        while (r.hasNext()) {
            final int ev = r.next();
            if (ev == XMLStreamConstants.START_ELEMENT) {
                switch (r.getLocalName()) {
                    case "row" -> row = new HashMap<>();
                    case "c" -> {
                        ref = r.getAttributeValue(null, "r");
                        type = r.getAttributeValue(null, "t");
                        value = null;
                    }
                    case "v" -> value = r.getElementText();
                    case "t" -> value = (value == null ? "" : value) + r.getElementText();
                    default -> { }
                }
            } else if (ev == XMLStreamConstants.END_ELEMENT) {
                if (r.getLocalName().equals("c") && row != null && ref != null && value != null) {
                    final String text = "s".equals(type) ? shared.get(Integer.parseInt(value.trim())) : value;
                    row.put(column(ref), text);
                } else if (r.getLocalName().equals("row") && row != null) {
                    final int width = row.keySet().stream().mapToInt(Integer::intValue).max().orElse(-1) + 1;
                    final List<String> list = new ArrayList<>(width);
                    for (int i = 0; i < width; i++) {
                        list.add(row.getOrDefault(i, ""));
                    }
                    rows.add(list);
                    row = null;
                }
            }
        }
        return rows;
    }

    // "AB12" -> 27
    static int column(final String ref) {
        int col = 0;
        for (int i = 0; i < ref.length() && Character.isLetter(ref.charAt(i)); i++) {
            col = col * 26 + (Character.toUpperCase(ref.charAt(i)) - 'A' + 1);
        }
        return col - 1;
    }
}
