FROM maven:3.9.11-eclipse-temurin-17 AS build
WORKDIR /src
COPY . .
RUN mvn -B -ntp verify
ARG SERVICE
RUN test -n "$SERVICE" && cp "$SERVICE/target/$SERVICE-2.0.0.jar" /app.jar
FROM eclipse-temurin:17-jre
WORKDIR /app
COPY --from=build /app.jar app.jar
USER 10001
ENTRYPOINT ["java","-jar","/app/app.jar"]
