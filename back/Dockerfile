# NorPress backend (Quarkus, JVM). Configuration comes from the environment at run time: DB_URL, DB_USER, DB_PASSWORD
# and every NORPRESS_* setting (see README.md). Flyway migrates the database on start.
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /app
COPY pom.xml .
RUN mvn -B -q dependency:go-offline || true
COPY src src
RUN mvn -B -q package -DskipTests

FROM eclipse-temurin:21-jre
# pg_dump for the database backups, from PostgreSQL's own repository so it matches the server (PostgreSQL 17). Before
# the application so this layer stays cached between releases.
RUN set -eux; apt-get update; apt-get install -y --no-install-recommends ca-certificates curl gnupg; \
    install -d /usr/share/postgresql-common/pgdg; \
    curl -fsSL -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc; \
    echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt $(. /etc/os-release && echo $VERSION_CODENAME)-pgdg main" > /etc/apt/sources.list.d/pgdg.list; \
    apt-get update; apt-get install -y --no-install-recommends postgresql-client-17; \
    apt-get purge -y gnupg; apt-get autoremove -y; rm -rf /var/lib/apt/lists/*; pg_dump --version
WORKDIR /app
COPY --from=build /app/target/quarkus-app/ ./
# application.properties listens on 127.0.0.1 for local work; inside a container it must listen on every interface
ENV QUARKUS_HTTP_HOST=0.0.0.0 PORT=9001
EXPOSE 9001
USER 10001
CMD ["java", "-jar", "quarkus-run.jar"]
