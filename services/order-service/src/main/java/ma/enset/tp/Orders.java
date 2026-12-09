package ma.enset.tp;

import feign.FeignException;
import feign.RequestInterceptor;
import jakarta.persistence.*;
import java.util.ArrayList;
import java.util.List;
import org.springframework.boot.*;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.cloud.openfeign.EnableFeignClients;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.context.annotation.Bean;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.http.*;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@SpringBootApplication
@EnableFeignClients
public class Orders {
    public static void main(String[] args) { SpringApplication.run(Orders.class, args); }

    @Bean CommandLineRunner seed(OrderRows db) {
        return args -> db.saveAll(List.of(new OrderRow(List.of(new ProductItem(1L, 2), new ProductItem(2L, 1))), new OrderRow(List.of(new ProductItem(2L, 1)))));
    }
}

@Entity
@Table(name="demo_orders")
class OrderRow {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
    @ElementCollection(fetch=FetchType.EAGER)
    @CollectionTable(name="demo_order_items", joinColumns=@JoinColumn(name="order_id"))
    @OrderColumn(name="line_index")
    private List<ProductItem> items = new ArrayList<>();
    protected OrderRow() {}
    OrderRow(List<ProductItem> items) { this.items.addAll(items); }
    Long id() { return id; }
    List<ProductItem> items() { return items; }
}

@Embeddable
class ProductItem {
    private Long productId;
    private int quantity;
    protected ProductItem() {}
    ProductItem(Long productId, int quantity) { this.productId=productId; this.quantity=quantity; }
    Long productId() { return productId; }
    int quantity() { return quantity; }
}

interface OrderRows extends JpaRepository<OrderRow, Long> {}

record ProductInfo(long id, String name, int stock) {}

@FeignClient(name="inventory-service", url="${inventory.url:http://localhost:18081}",
             configuration=InventoryAuthorization.class)
interface InventoryClient {
    @GetMapping("/api/products/{id}") ProductInfo product(@PathVariable("id") long id);
}

// Deliberately scoped to this Feign client; the destination is configuration, not user input.
class InventoryAuthorization {
    @Bean RequestInterceptor userBearer() {
        return request -> {
            var authenticated = SecurityContextHolder.getContext().getAuthentication();
            if (authenticated instanceof JwtAuthenticationToken jwt) {
                request.header(HttpHeaders.AUTHORIZATION, "Bearer " + jwt.getToken().getTokenValue());
            }
        };
    }
}

@RestController
class OrderController {
    record Line(int quantity, ProductInfo product) {}
    record View(long id, List<Line> items) {}
    record Created(long id) {}
    record Draft(long productId, int quantity) {}
    private final OrderRows db;
    private final InventoryClient inventory;
    OrderController(OrderRows db, InventoryClient inventory) { this.db=db; this.inventory=inventory; }

    @GetMapping("/health") String health() { return "UP"; }

    @GetMapping("/api/orders") List<View> orders() {
        return db.findAll().stream().map(this::view).toList();
    }

    @GetMapping("/api/orders/{id}") View details(@PathVariable long id) {
        var order=db.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        return view(order);
    }

    @PostMapping("/api/orders") ResponseEntity<Created> create(@RequestBody Draft draft) {
        if (draft.productId() < 1 || draft.quantity() < 1 || draft.quantity() > 10) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Produit ou quantité invalide");
        }
        product(draft.productId(), HttpStatus.BAD_REQUEST);
        var saved=db.save(new OrderRow(List.of(new ProductItem(draft.productId(),draft.quantity()))));
        return ResponseEntity.status(HttpStatus.CREATED).body(new Created(saved.id()));
    }

    private View view(OrderRow row) {
        return new View(row.id(), row.items().stream()
            .map(line -> new Line(line.quantity(), product(line.productId(), HttpStatus.BAD_GATEWAY))).toList());
    }

    private ProductInfo product(long id, HttpStatus absent) {
        try { return inventory.product(id); }
        catch (FeignException.NotFound e) { throw new ResponseStatusException(absent, "Produit introuvable"); }
        catch (FeignException e) { throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Inventaire indisponible"); }
    }
}
