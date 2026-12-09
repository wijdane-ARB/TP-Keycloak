package ma.enset.tp;

import jakarta.persistence.*;
import java.util.List;
import org.springframework.boot.*;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@SpringBootApplication
public class Inventory {
    public static void main(String[] args) { SpringApplication.run(Inventory.class, args); }

    @Bean CommandLineRunner seed(Products db) {
        return args -> db.saveAll(List.of(new Product(1L, "Clavier", 12), new Product(2L, "Souris", 25)));
    }
}

@Entity
class Product {
    @Id private Long id;
    private String name;
    private int stock;
    protected Product() {}
    Product(Long id, String name, int stock) { this.id=id; this.name=name; this.stock=stock; }
    public Long getId() { return id; }
    public String getName() { return name; }
    public int getStock() { return stock; }
}

interface Products extends JpaRepository<Product, Long> {}

@RestController
class InventoryController {
    private final Products db;
    InventoryController(Products db) { this.db=db; }

    @GetMapping("/health") String health() { return "UP"; }

    @GetMapping("/api/products") List<Product> products() { return db.findAll(); }

    @GetMapping("/api/products/{id}") Product product(@PathVariable long id) {
        return db.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }
}
