module bndspace-playground

go 1.27.4

// npm packages can contain Go files.
ignore ./frontend

require (
	github.com/coreos/go-oidc/v3 v3.22.0
	golang.org/x/oauth2 v0.38.0
)

require github.com/go-jose/go-jose/v4 v4.1.8 // indirect
