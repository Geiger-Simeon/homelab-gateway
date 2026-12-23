package homelab.calories;

import java.time.LocalDate;
import java.util.List;

import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

interface EntryRepository extends JpaRepository<Entry, Long> {

    List<Entry> findByOwnerAndDateOrderByCreatedAtAsc(String owner, LocalDate date);

    List<Entry> findByOwnerAndDateBetween(String owner, LocalDate from, LocalDate to);

    List<Entry> findByOwnerAndDateAndMealOrderByCreatedAtAsc(String owner, LocalDate date, Meal meal);

    List<Entry> findByOwnerOrderByCreatedAtDesc(String owner, Pageable page);
}
