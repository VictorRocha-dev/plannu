# The API: built with the Maven wrapper, run on a small JRE as a user with no privileges.
# Layers as in https://docs.spring.io/spring-boot/reference/packaging/container-images/dockerfiles.html
# Tests are not run here (they need Docker): CI runs `./mvnw verify`.
# A jar is the same on amd64 and arm64, so it is always built on the machine's own architecture (no emulation).
FROM --platform=$BUILDPLATFORM eclipse-temurin:25.0.5.1_2-jdk-alpine AS build
WORKDIR /src
# pom.xml picks the JDK from this file: here it is the one of the image.
RUN mkdir -p ~/.m2 && printf '%s' '<toolchains><toolchain><type>jdk</type><provides><version>25</version></provides>' \
  "<configuration><jdkHome>$JAVA_HOME</jdkHome></configuration></toolchain></toolchains>" >~/.m2/toolchains.xml
COPY mvnw pom.xml ./
COPY .mvn .mvn
# One cached layer with every dependency: a change in the code does not download them again.
RUN chmod +x mvnw && ./mvnw -B -q dependency:go-offline
COPY src src
RUN ./mvnw -B -q package -DskipTests && mv target/plannu-api-*.jar application.jar \
  && java -Djarmode=tools -jar application.jar extract --layers --destination extracted

FROM eclipse-temurin:25.0.5.1_2-jre-alpine
RUN adduser -D -H -u 10001 plannu && install -d -o plannu -g plannu -m 700 /data/files
WORKDIR /application
COPY --from=build /src/extracted/dependencies/ ./
COPY --from=build /src/extracted/spring-boot-loader/ ./
COPY --from=build /src/extracted/snapshot-dependencies/ ./
COPY --from=build /src/extracted/application/ ./
USER plannu
ENV FILES_DIR=/data/files
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=5s --start-period=180s --retries=6 \
  CMD wget -qO /dev/null http://127.0.0.1:8080/actuator/health/readiness
# The heap follows the memory limit of the container; out of memory ends the process, and Docker starts it again.
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=60", "-XX:+ExitOnOutOfMemoryError", "-jar", "application.jar"]
