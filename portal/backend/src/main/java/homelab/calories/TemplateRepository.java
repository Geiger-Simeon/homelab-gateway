package homelab.calories;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

interface TemplateRepository extends JpaRepository<Template, Long> {

    List<Template> findByOwnerOrderByNameAsc(String owner);
}
