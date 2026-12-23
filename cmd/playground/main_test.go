package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSignInConfiguration(t *testing.T) {
	names := []string{"OIDC_ISSUER", "OIDC_CLIENT_ID", "OIDC_CLIENT_SECRET", "SESSION_KEY", "ORIGIN"}
	for _, name := range names {
		t.Setenv(name, "")
		t.Setenv(name+"_FILE", "")
	}
	if s, err := signIn(); s != nil || err != nil {
		t.Errorf("nothing set: %v, %v", s, err)
	}
	t.Setenv("OIDC_ISSUER", "https://auth.example")
	t.Setenv("OIDC_CLIENT_ID", "playground")
	t.Setenv("ORIGIN", "https://play.example")
	t.Setenv("SESSION_KEY", strings.Repeat("k", 32))
	if _, err := signIn(); err == nil || err.Error() != "sign-in needs OIDC_CLIENT_SECRET" {
		t.Errorf("secret missing: %v", err)
	}
	file := filepath.Join(t.TempDir(), "secret")
	if err := os.WriteFile(file, []byte("from-file\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("OIDC_CLIENT_SECRET_FILE", file)
	if s, err := signIn(); err != nil || s.ClientSecret != "from-file" {
		t.Errorf("secret from a file: %v", err)
	}
}
