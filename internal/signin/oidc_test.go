package signin

import (
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/coreos/go-oidc/v3/oidc/oidctest"
)

// issuer is a stand-in for BNDSpace Auth. Tests change its fields to misbehave.
type issuer struct {
	*httptest.Server
	key           *rsa.PrivateKey
	challenge     string // from the authorization request
	claims        map[string]any
	userInfo      map[string]any
	tokenStatus   int
	tokenRequests int
	unhealthy     bool // Auth's own service is down, but Hydra answers
}

func newIssuer(t *testing.T) *issuer {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	i := &issuer{key: key, tokenStatus: 200}
	keys := &oidctest.Server{PublicKeys: []oidctest.PublicKey{{PublicKey: key.Public(), KeyID: "k", Algorithm: oidc.RS256}}}
	mux := http.NewServeMux()
	mux.Handle("/keys", keys)
	mux.HandleFunc("/.well-known/openid-configuration", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, map[string]any{
			"issuer": i.URL, "authorization_endpoint": i.URL + "/oauth2/auth", "token_endpoint": i.URL + "/oauth2/token",
			"jwks_uri": i.URL + "/keys", "userinfo_endpoint": i.URL + "/userinfo", "id_token_signing_alg_values_supported": []string{"RS256"},
		})
	})
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, _ *http.Request) {
		if i.unhealthy {
			w.WriteHeader(http.StatusBadGateway)
		}
	})
	mux.HandleFunc("/oauth2/token", func(w http.ResponseWriter, r *http.Request) {
		i.tokenRequests++
		id, secret, _ := r.BasicAuth()
		sum := sha256.Sum256([]byte(r.FormValue("code_verifier")))
		if id != "playground" || secret != "secret" || r.FormValue("code") != "good" ||
			r.FormValue("redirect_uri") != "https://play.example/signin/callback" ||
			base64.RawURLEncoding.EncodeToString(sum[:]) != i.challenge {
			http.Error(w, `{"error":"invalid_grant"}`, http.StatusBadRequest)
			return
		}
		if i.tokenStatus != 200 {
			http.Error(w, "down", i.tokenStatus)
			return
		}
		claims, _ := json.Marshal(i.claims)
		writeJSON(w, map[string]any{
			"access_token": "access", "token_type": "bearer", "expires_in": 60,
			"id_token": oidctest.SignIDToken(i.key, "k", oidc.RS256, string(claims)),
		})
	})
	mux.HandleFunc("/userinfo", func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer access" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		writeJSON(w, i.userInfo)
	})
	i.Server = httptest.NewServer(mux)
	t.Cleanup(i.Close)
	return i
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}

// begin presses the sign-in link, and prepares the issuer to answer correctly.
func (i *issuer) begin(t *testing.T, s *Service) (*http.Cookie, url.Values) {
	t.Helper()
	w := httptest.NewRecorder()
	s.Start(w, httptest.NewRequest("GET", "/signin", nil))
	res := w.Result()
	to, err := url.Parse(res.Header.Get("Location"))
	if err != nil || res.StatusCode != http.StatusSeeOther || !strings.HasPrefix(to.String(), i.URL+"/oauth2/auth?") {
		t.Fatalf("status %d to %q", res.StatusCode, to)
	}
	q := to.Query()
	i.challenge = q.Get("code_challenge")
	i.claims = map[string]any{
		"iss": i.URL, "aud": "playground", "sub": "sub-1", "nonce": q.Get("nonce"),
		"iat": time.Now().Unix(), "exp": time.Now().Add(time.Minute).Unix(),
	}
	i.userInfo = map[string]any{"sub": "sub-1", "preferred_username": "小明"}
	return find(res, attemptCookie), q
}

func find(res *http.Response, name string) *http.Cookie {
	for _, c := range res.Cookies() {
		if c.Name == name {
			return c
		}
	}
	return nil
}

func finish(s *Service, query string, attempt *http.Cookie) *http.Response {
	r := httptest.NewRequest("GET", "/signin/callback?"+query, nil)
	if attempt != nil {
		r.AddCookie(attempt)
	}
	w := httptest.NewRecorder()
	s.Callback(w, r)
	return w.Result()
}

func TestStart(t *testing.T) {
	i := newIssuer(t)
	attempt, q := i.begin(t, newService(t, i.URL))
	for k, want := range map[string]string{
		"client_id": "playground", "response_type": "code", "scope": "openid profile",
		"code_challenge_method": "S256", "redirect_uri": "https://play.example/signin/callback",
	} {
		if q.Get(k) != want {
			t.Errorf("%s = %q, want %q", k, q.Get(k), want)
		}
	}
	if len(q.Get("state")) < 22 || len(q.Get("nonce")) < 22 || q.Get("state") == q.Get("nonce") || len(q.Get("code_challenge")) != 43 {
		t.Errorf("weak values in %v", q)
	}
	if attempt == nil || attempt.Name != "__Host-signin" || attempt.MaxAge != 600 || !attempt.HttpOnly || !attempt.Secure || attempt.SameSite != http.SameSiteLaxMode {
		t.Errorf("attempt cookie %+v", attempt)
	}
}

func TestStartUnavailable(t *testing.T) {
	closed := httptest.NewServer(http.NotFoundHandler())
	closed.Close()
	release := make(chan struct{})
	silent := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { <-release }))
	defer silent.Close()
	defer close(release)
	halfDown := newIssuer(t)
	halfDown.unhealthy = true
	for name, issuer := range map[string]string{"closed": closed.URL, "silent": silent.URL, "only discovery works": halfDown.URL} {
		began := time.Now()
		w := httptest.NewRecorder()
		newService(t, issuer).Start(w, httptest.NewRequest("GET", "/signin", nil))
		if got := w.Result().Header.Get("Location"); got != "/?notice=signin-unavailable" || w.Code != http.StatusSeeOther {
			t.Errorf("%s: status %d to %q", name, w.Code, got)
		}
		if took := time.Since(began); took > 3*time.Second {
			t.Errorf("%s: took %v", name, took)
		}
	}
}

func TestCallback(t *testing.T) {
	i := newIssuer(t)
	s := newService(t, i.URL)
	attempt, q := i.begin(t, s)
	res := finish(s, "code=good&state="+q.Get("state"), attempt)
	if res.StatusCode != http.StatusSeeOther || res.Header.Get("Location") != "/" {
		t.Fatalf("status %d to %q", res.StatusCode, res.Header.Get("Location"))
	}
	if u, ok := s.User(requestWith(find(res, sessionCookie))); !ok || u != (User{Subject: "sub-1", Name: "小明"}) {
		t.Errorf("user %+v, %v", u, ok)
	}
	if c := find(res, attemptCookie); c == nil || c.MaxAge >= 0 {
		t.Errorf("attempt cookie not cleared: %+v", c)
	}
}

func TestCallbackRefuses(t *testing.T) {
	const failed, cancelled = "/?notice=signin-failed", "/?notice=signin-cancelled"
	cases := map[string]struct {
		query  string // STATE stands for the right state
		change func(*issuer)
		drop   bool // the attempt cookie
		late   bool
		to     string
		reach  bool // the token endpoint is called
	}{
		"cancelled":          {query: "error=access_denied&state=STATE", to: cancelled},
		"cancel, bad state":  {query: "error=access_denied&state=x", to: failed},
		"other error":        {query: "error=server_error&state=STATE", to: failed},
		"wrong state":        {query: "code=good&state=x", to: failed},
		"no state":           {query: "code=good", to: failed},
		"no attempt":         {query: "code=good&state=STATE", drop: true, to: failed},
		"attempt too old":    {query: "code=good&state=STATE", late: true, to: failed},
		"wrong code":         {query: "code=bad&state=STATE", to: failed, reach: true},
		"wrong nonce":        {query: "code=good&state=STATE", change: func(i *issuer) { i.claims["nonce"] = "x" }, to: failed, reach: true},
		"no nonce":           {query: "code=good&state=STATE", change: func(i *issuer) { delete(i.claims, "nonce") }, to: failed, reach: true},
		"wrong audience":     {query: "code=good&state=STATE", change: func(i *issuer) { i.claims["aud"] = "other" }, to: failed, reach: true},
		"wrong issuer":       {query: "code=good&state=STATE", change: func(i *issuer) { i.claims["iss"] = "https://other.example" }, to: failed, reach: true},
		"expired token":      {query: "code=good&state=STATE", change: func(i *issuer) { i.claims["exp"] = time.Now().Add(-time.Hour).Unix() }, to: failed, reach: true},
		"another subject":    {query: "code=good&state=STATE", change: func(i *issuer) { i.userInfo["sub"] = "sub-2" }, to: failed, reach: true},
		"no username":        {query: "code=good&state=STATE", change: func(i *issuer) { delete(i.userInfo, "preferred_username") }, to: failed, reach: true},
		"token endpoint 500": {query: "code=good&state=STATE", change: func(i *issuer) { i.tokenStatus = 500 }, to: failed, reach: true},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			i := newIssuer(t)
			s := newService(t, i.URL)
			attempt, q := i.begin(t, s)
			if c.change != nil {
				c.change(i)
			}
			if c.drop {
				attempt = nil
			}
			if c.late {
				s.now = func() time.Time { return time.Now().Add(601 * time.Second) }
			}
			res := finish(s, strings.ReplaceAll(c.query, "STATE", q.Get("state")), attempt)
			if got := res.Header.Get("Location"); got != c.to || res.StatusCode != http.StatusSeeOther {
				t.Errorf("status %d to %q, want %q", res.StatusCode, got, c.to)
			}
			if find(res, sessionCookie) != nil {
				t.Error("signed in")
			}
			if reached := i.tokenRequests > 0; reached != c.reach {
				t.Errorf("token endpoint called: %v, want %v", reached, c.reach)
			}
		})
	}
}

func TestStrayCallbackKeepsTheAttempt(t *testing.T) {
	i := newIssuer(t)
	s := newService(t, i.URL)
	attempt, q := i.begin(t, s)
	if c := find(finish(s, "code=good&state=older", attempt), attemptCookie); c != nil {
		t.Errorf("an older tab's return cleared the attempt: %+v", c)
	}
	res := finish(s, "code=good&state="+q.Get("state"), attempt)
	if find(res, sessionCookie) == nil {
		t.Error("the current attempt no longer works")
	}
}

func TestCallbackWhileAuthIsSilent(t *testing.T) {
	i := newIssuer(t)
	s := newService(t, i.URL)
	attempt, q := i.begin(t, s)
	release := make(chan struct{})
	silent := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) { <-release }))
	defer silent.Close()
	defer close(release)
	http.DefaultTransport.(*http.Transport).CloseIdleConnections()
	i.Config.Handler = silent.Config.Handler
	began := time.Now()
	res := finish(s, "code=good&state="+q.Get("state"), attempt)
	if got := res.Header.Get("Location"); got != "/?notice=signin-failed" {
		t.Errorf("sent to %q", got)
	}
	if took := time.Since(began); took > 3*time.Second {
		t.Errorf("took %v", took)
	}
}

func TestSignOut(t *testing.T) {
	s := newService(t, "https://auth.example")
	w := httptest.NewRecorder()
	s.SignOut(w, httptest.NewRequest("POST", "/signout", nil))
	c := find(w.Result(), sessionCookie)
	if w.Code != http.StatusSeeOther || w.Header().Get("Location") != "/" || c == nil || c.MaxAge >= 0 {
		t.Errorf("status %d to %q, cookie %+v", w.Code, w.Header().Get("Location"), c)
	}
	if c := find(w.Result(), attemptCookie); c == nil || c.MaxAge >= 0 {
		t.Error("a sign-in begun in another tab could still finish")
	}
	if got := s.AccountURL(); got != "https://auth.example/account" {
		t.Error(fmt.Sprint("account ", got))
	}
}
