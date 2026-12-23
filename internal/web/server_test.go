package web

import (
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"testing/fstest"

	"bndspace-playground/internal/apps"
	"bndspace-playground/internal/signin"
)

func testServer(t *testing.T) http.Handler {
	t.Helper()
	return testServerWith(t, "../../frontend/index.html")
}

func testServerWith(t *testing.T, page string) http.Handler {
	t.Helper()
	return serve(t, page, nil)
}

func testServerSignIn(t *testing.T, s *signin.Service) http.Handler {
	t.Helper()
	return serve(t, "../../frontend/index.html", s)
}

func serve(t *testing.T, page string, s *signin.Service) http.Handler {
	t.Helper()
	index, err := os.ReadFile(page)
	if err != nil {
		t.Fatal(err)
	}
	list, err := apps.Default()
	if err != nil {
		t.Fatal(err)
	}
	h, err := New(Config{Apps: list, SignIn: s, Dist: fstest.MapFS{
		"index.html":          {Data: index},
		"assets/x-abc.js":     {Data: []byte("1")},
		"stills/day-wide.jpg": {Data: []byte("jpg")},
	}})
	if err != nil {
		t.Fatal(err)
	}
	return h
}

func do(h http.Handler, r *http.Request) *http.Response {
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w.Result()
}

func TestHeaders(t *testing.T) {
	h := testServer(t)
	cases := []struct {
		path   string
		status int
		cache  string
	}{
		{"/healthz", 200, ""},
		{"/assets/x-abc.js", 200, "public, max-age=31536000, immutable"},
		{"/stills/day-wide.jpg", 200, "public, max-age=86400"},
		{"/assets/", 404, ""},
		{"/assets/missing.js", 404, ""},
		{"/nothing", 404, ""},
	}
	for _, c := range cases {
		res := do(h, httptest.NewRequest("GET", c.path, nil))
		if res.StatusCode != c.status {
			t.Errorf("%s: status %d, want %d", c.path, res.StatusCode, c.status)
		}
		for k, v := range map[string]string{
			"Cache-Control":           c.cache,
			"Content-Security-Policy": "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
			"X-Content-Type-Options":  "nosniff",
			"Referrer-Policy":         "strict-origin-when-cross-origin",
		} {
			if got := res.Header.Get(k); got != v {
				t.Errorf("%s: %s = %q, want %q", c.path, k, got, v)
			}
		}
	}
}

func TestCrossSitePostRefused(t *testing.T) {
	r := httptest.NewRequest("POST", "/healthz", nil)
	r.Header.Set("Sec-Fetch-Site", "cross-site")
	if res := do(testServer(t), r); res.StatusCode != http.StatusForbidden {
		t.Errorf("status %d, want 403", res.StatusCode)
	}
}
