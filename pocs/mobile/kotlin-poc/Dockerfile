# Builds the APK with Docker only:
#   docker build --output type=local,dest=out .
FROM ghcr.io/cirruslabs/android-sdk:36 AS build
WORKDIR /app
COPY . .
RUN ./gradlew --no-daemon :androidApp:assembleRelease

FROM scratch
COPY --from=build /app/androidApp/build/outputs/apk/release/androidApp-release.apk /area-kotlin-poc.apk
