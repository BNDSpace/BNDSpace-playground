FROM node:22-slim AS page
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm ci
COPY frontend/ ./
RUN npm run build

FROM golang:1.27.4 AS program
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY cmd/ cmd/
COPY internal/ internal/
RUN CGO_ENABLED=0 go build -trimpath -o /playground ./cmd/playground

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=program /playground /playground
COPY --from=page /app/frontend/dist /dist
ENV DIST_DIR=/dist
EXPOSE 8080
USER nonroot
ENTRYPOINT ["/playground"]
