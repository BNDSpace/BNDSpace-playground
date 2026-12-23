package signin

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"golang.org/x/oauth2"
)

const (
	CallbackPath = "/signin/callback"

	// Notices shown on the lobby after a sign-in that didn't work.
	NoticeUnavailable = "signin-unavailable"
	NoticeCancelled   = "signin-cancelled"
	NoticeFailed      = "signin-failed"
)

type attempt struct {
	State, Nonce, Verifier string
	Expires                int64
}

func (s *Service) AccountURL() string { return s.Issuer + "/account" }

// ready checks Auth's own pages. Discovery comes from Hydra beside it, so it can
// succeed while the sign-in page is down.
func (s *Service) ready(ctx context.Context) error {
	r, err := http.NewRequestWithContext(ctx, http.MethodGet, s.Issuer+"/healthz", nil)
	if err != nil {
		return err
	}
	res, err := http.DefaultClient.Do(r)
	if err != nil {
		return err
	}
	_ = res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("health check: %s", res.Status)
	}
	return nil
}

func (s *Service) discover(ctx context.Context) (*oidc.Provider, *oauth2.Config, error) {
	ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	provider, err := oidc.NewProvider(ctx, s.Issuer)
	if err != nil {
		return nil, nil, err
	}
	endpoint := provider.Endpoint()
	endpoint.AuthStyle = oauth2.AuthStyleInHeader
	return provider, &oauth2.Config{
		ClientID: s.ClientID, ClientSecret: s.ClientSecret, Endpoint: endpoint,
		RedirectURL: s.Origin + CallbackPath, Scopes: []string{oidc.ScopeOpenID, "profile"},
	}, nil
}

// Start sends the visitor to Auth.
func (s *Service) Start(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()
	_, config, err := s.discover(ctx)
	if err == nil {
		err = s.ready(ctx)
	}
	if err != nil {
		slog.Warn("sign-in unavailable", "error", err)
		back(w, r, NoticeUnavailable)
		return
	}
	a := attempt{
		State: rand.Text(), Nonce: rand.Text(), Verifier: oauth2.GenerateVerifier(),
		Expires: s.now().Unix() + attemptSeconds,
	}
	s.setCookie(w, attemptCookie, attemptSeconds, a)
	http.Redirect(w, r, config.AuthCodeURL(a.State, oidc.Nonce(a.Nonce), oauth2.S256ChallengeOption(a.Verifier)), http.StatusSeeOther)
}

// Callback receives the visitor back from Auth.
func (s *Service) Callback(w http.ResponseWriter, r *http.Request) {
	var a attempt
	if !s.readCookie(r, attemptCookie, &a) || s.now().Unix() >= a.Expires ||
		subtle.ConstantTimeCompare([]byte(r.FormValue("state")), []byte(a.State)) != 1 {
		slog.Warn("sign-in failed", "error", "no matching attempt")
		back(w, r, NoticeFailed)
		return
	}
	// Not before: an older tab's return must not end the newer attempt.
	clearCookie(w, attemptCookie)
	if code := r.FormValue("error"); code != "" {
		if code == "access_denied" {
			back(w, r, NoticeCancelled)
			return
		}
		slog.Warn("sign-in failed", "error", "refused by Auth")
		back(w, r, NoticeFailed)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	// The library fetches signing keys in the background, outside ctx's limit.
	ctx = oidc.ClientContext(ctx, &http.Client{Timeout: 10 * time.Second})
	user, err := s.exchange(ctx, r.FormValue("code"), a)
	if err != nil {
		slog.Warn("sign-in failed", "error", err)
		back(w, r, NoticeFailed)
		return
	}
	s.SetSession(w, user)
	http.Redirect(w, r, "/", http.StatusSeeOther)
}

// exchange turns the code into a user. Its errors name the step only, because
// the library's own can quote Auth's responses.
func (s *Service) exchange(ctx context.Context, code string, a attempt) (User, error) {
	provider, config, err := s.discover(ctx)
	if err != nil {
		return User{}, fmt.Errorf("discovery: %w", err)
	}
	token, err := config.Exchange(ctx, code, oauth2.VerifierOption(a.Verifier))
	if err != nil {
		return User{}, errors.New("code exchange")
	}
	raw, _ := token.Extra("id_token").(string)
	id, err := provider.Verifier(&oidc.Config{ClientID: s.ClientID}).Verify(ctx, raw)
	if err != nil {
		return User{}, errors.New("ID token")
	}
	// The library checks neither the nonce nor that both subjects match.
	if subtle.ConstantTimeCompare([]byte(id.Nonce), []byte(a.Nonce)) != 1 {
		return User{}, errors.New("nonce")
	}
	info, err := provider.UserInfo(ctx, oauth2.StaticTokenSource(token))
	if err != nil {
		return User{}, errors.New("user info")
	}
	var claims struct {
		Name string `json:"preferred_username"`
	}
	if info.Subject == "" || info.Subject != id.Subject {
		return User{}, errors.New("subject")
	}
	if err := info.Claims(&claims); err != nil || claims.Name == "" {
		return User{}, errors.New("username")
	}
	return User{Subject: id.Subject, Name: claims.Name}, nil
}

// SignOut ends the playground session, and any sign-in begun in another tab. The
// Auth session stays.
func (s *Service) SignOut(w http.ResponseWriter, r *http.Request) {
	clearCookie(w, sessionCookie)
	clearCookie(w, attemptCookie)
	http.Redirect(w, r, "/", http.StatusSeeOther)
}

func back(w http.ResponseWriter, r *http.Request, notice string) {
	http.Redirect(w, r, "/?notice="+notice, http.StatusSeeOther)
}
