# Cirkit compile service. Untested locally (we use Homebrew arduino-cli in development);
# this is the image for hosting the compiler next to the app later.
#   docker build -t cirkit-compiler services/compiler
#   docker run --rm -p 3300:3300 --network none cirkit-compiler   (no network at runtime)
FROM node:24-bookworm-slim

ARG ARDUINO_CLI_VERSION=1.6.1
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl \
  && curl -fsSL https://raw.githubusercontent.com/arduino/arduino-cli/master/install.sh \
     | BINDIR=/usr/local/bin sh -s ${ARDUINO_CLI_VERSION} \
  && apt-get purge -y curl && apt-get autoremove -y && rm -rf /var/lib/apt/lists/*

# Core and libraries are baked in at build time, so compiling never needs the network.
ENV ARDUINO_DIRECTORIES_DATA=/opt/arduino/data \
    ARDUINO_DIRECTORIES_USER=/opt/arduino/user
RUN arduino-cli core update-index \
  && arduino-cli core install arduino:avr@1.8.8 \
  && arduino-cli lib install "Servo@1.3.0" "LiquidCrystal I2C@1.1.2" "DHT sensor library" "Adafruit Unified Sensor" \
  && chmod -R a+rX /opt/arduino

WORKDIR /app
COPY server.mjs ./
USER node
ENV HOST=0.0.0.0 PORT=3300 NODE_ENV=production
EXPOSE 3300
CMD ["node", "server.mjs"]
