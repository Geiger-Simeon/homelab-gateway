package homelab.calories;

import org.springframework.data.jpa.repository.JpaRepository;

interface ImportRepository extends JpaRepository<ImportRecord, FoodSource> {
}
