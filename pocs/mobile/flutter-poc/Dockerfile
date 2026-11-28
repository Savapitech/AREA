# Builds the APK with Docker only:
#   docker build --platform linux/amd64 --output type=local,dest=out .
FROM ghcr.io/cirruslabs/android-sdk:36 AS build
ARG FLUTTER_VERSION=3.50.1
RUN git clone --quiet --depth 1 --branch ${FLUTTER_VERSION} https://github.com/flutter/flutter.git /opt/flutter
ENV PATH="/opt/flutter/bin:${PATH}"
WORKDIR /app
COPY . .
RUN flutter build apk --release --target-platform android-arm64,android-x64

FROM scratch
COPY --from=build /app/build/app/outputs/flutter-apk/app-release.apk /area-flutter-poc.apk
