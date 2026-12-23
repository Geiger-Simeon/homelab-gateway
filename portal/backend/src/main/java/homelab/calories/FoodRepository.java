package homelab.calories;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

interface FoodRepository extends JpaRepository<Food, Long> {

    List<Food> findBySource(FoodSource source);

    List<Food> findBySourceAndDeletedFalse(FoodSource source);

    List<Food> findByOwnerAndDeletedFalseOrderByNameAsc(String owner);

    Optional<Food> findFirstByOwnerAndBarcodeAndDeletedFalse(String owner, String barcode);
}
