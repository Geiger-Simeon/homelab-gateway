package homelab.calories;

import org.springframework.data.jpa.repository.JpaRepository;

interface GoalsRepository extends JpaRepository<Goals, String> {
}
