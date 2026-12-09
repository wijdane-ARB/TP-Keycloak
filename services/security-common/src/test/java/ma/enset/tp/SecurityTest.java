package ma.enset.tp;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import static org.junit.jupiter.api.Assertions.*;

class SecurityTest {
    String issuer = "http://localhost:18080/realms/bdcc-realm";
    Jwt token(String iss, String aud, String typ, Instant expiration) {
        return Jwt.withTokenValue("fixture-only").header("alg", "RS256").issuer(iss)
            .audience(List.of(aud)).claim("typ", typ).expiresAt(expiration)
            .claim("realm_access", Map.of("roles", List.of("USER", "admin")))
            .build();
    }
    @Test void acceptsExpectedClaims() {
        var jwt = token(issuer, "tp-api", "Bearer", Instant.now().plusSeconds(180));
        assertFalse(Security.validators(issuer).validate(jwt).hasErrors());
    }
    @Test void rejectsWrongAudience() {
        assertTrue(Security.validators(issuer).validate(token(issuer, "account", "Bearer", Instant.now().plusSeconds(180))).hasErrors());
    }
    @Test void rejectsRefreshType() {
        assertTrue(Security.validators(issuer).validate(token(issuer, "tp-api", "Refresh", Instant.now().plusSeconds(180))).hasErrors());
    }
    @Test void rejectsWrongIssuer() {
        assertTrue(Security.validators(issuer).validate(token("http://localhost/another", "tp-api", "Bearer", Instant.now().plusSeconds(180))).hasErrors());
    }
    @Test void rejectsExpiredToken() {
        assertTrue(Security.validators(issuer).validate(token(issuer, "tp-api", "Bearer", Instant.now().minusSeconds(180))).hasErrors());
    }
    @Test void mapsOnlyTpRoles() {
        var jwt = token(issuer, "tp-api", "Bearer", Instant.now().plusSeconds(180));
        assertEquals(List.of("ROLE_USER"), Security.roles(jwt).stream().map(GrantedAuthority::getAuthority).toList());
    }
}
