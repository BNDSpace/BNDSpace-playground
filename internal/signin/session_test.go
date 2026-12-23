package signin

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

var testKey = []byte("0123456789abcdef0123456789abcdef")

func newService(t *testing.T, issuer string) *Service {
	t.Helper()
	s, err := New(Config{Issuer: issuer, ClientID: "playground", ClientSecret: "secret", Origin: "https://play.example", Key: testKey})
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func requestWith(cookies ...*http.Cookie) *http.Request {
	r := httptest.NewRequest("GET", "/", nil)
	for _, c := range cookies {
		r.AddCookie(c)
	}
	return r
}

func signedIn(s *Service) *http.Cookie {
	w := httptest.NewRecorder()
	s.SetSession(w, User{Subject: "sub-1", Name: "小明"})
	return w.Result().Cookies()[0]
}

func TestSessionRoundTrip(t *testing.T) {
	s := newService(t, "https://auth.example")
	c := signedIn(s)
	if c.Name != "__Host-session" || !c.HttpOnly || !c.Secure || c.SameSite != http.SameSiteLaxMode || c.Path != "/" || c.Domain != "" || c.MaxAge != 3600 {
		t.Errorf("cookie %+v", c)
	}
	if u, ok := s.User(requestWith(c)); !ok || u != (User{Subject: "sub-1", Name: "小明"}) {
		t.Errorf("user %+v, %v", u, ok)
	}
	if _, ok := s.User(requestWith()); ok {
		t.Error("signed in without a cookie")
	}
}

func TestSessionExpires(t *testing.T) {
	s := newService(t, "https://auth.example")
	c := signedIn(s)
	s.now = func() time.Time { return time.Now().Add(3601 * time.Second) }
	if _, ok := s.User(requestWith(c)); ok {
		t.Error("still signed in after an hour")
	}
}

func TestSessionRefusesForgery(t *testing.T) {
	s := newService(t, "https://auth.example")
	good := signedIn(s).Value
	payload, signature, _ := strings.Cut(good, ".")

	other := newService(t, "https://auth.example")
	other.key = []byte("another key another key another k")
	attempt := httptest.NewRecorder()
	s.setCookie(attempt, attemptCookie, 600, session{Subject: "sub-1", Name: "x", Expires: time.Now().Add(time.Hour).Unix()})

	for name, value := range map[string]string{
		"changed payload":          swapFirst(payload) + "." + signature,
		"changed signature":        payload + "." + swapFirst(signature),
		"no signature":             payload,
		"empty signature":          payload + ".",
		"another key":              signedIn(other).Value,
		"signed as another cookie": attempt.Result().Cookies()[0].Value,
		"empty":                    "",
	} {
		if value == good {
			t.Fatalf("%s: test did not change the cookie", name)
		}
		if _, ok := s.User(requestWith(&http.Cookie{Name: sessionCookie, Value: value})); ok {
			t.Errorf("%s: accepted", name)
		}
	}
}

func swapFirst(s string) string {
	if s[0] == 'A' {
		return "B" + s[1:]
	}
	return "A" + s[1:]
}

func TestSessionBelongsToOneIssuerAndClient(t *testing.T) {
	c := signedIn(newService(t, "https://auth.example"))
	if _, ok := newService(t, "https://other.example").User(requestWith(c)); ok {
		t.Error("accepted under another issuer")
	}
	other, err := New(Config{Issuer: "https://auth.example", ClientID: "other", ClientSecret: "secret", Origin: "https://play.example", Key: testKey})
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := other.User(requestWith(c)); ok {
		t.Error("accepted under another client")
	}
}

func TestNewRefuses(t *testing.T) {
	good := Config{Issuer: "https://auth.example", ClientID: "a", ClientSecret: "b", Origin: "https://play.example", Key: testKey}
	for name, change := range map[string]func(*Config){
		"short key":        func(c *Config) { c.Key = testKey[:31] },
		"http origin":      func(c *Config) { c.Origin = "http://play.example" },
		"origin with path": func(c *Config) { c.Origin = "https://play.example/x" },
		"http issuer":      func(c *Config) { c.Issuer = "http://auth.example" },
		"no client":        func(c *Config) { c.ClientID = "" },
		"no secret":        func(c *Config) { c.ClientSecret = "" },
	} {
		c := good
		change(&c)
		if _, err := New(c); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
	good.Origin, good.Issuer = "http://localhost:8080", "http://localhost:8787"
	if _, err := New(good); err != nil {
		t.Errorf("local development: %v", err)
	}
}
