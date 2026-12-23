// Package signin signs visitors in with BNDSpace Auth. Everything it remembers
// is in signed cookies.
package signin

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const (
	sessionCookie  = "__Host-session"
	sessionSeconds = 3600 // Auth asks apps to recheck access at least hourly.
	attemptCookie  = "__Host-signin"
	attemptSeconds = 600
)

type Config struct {
	Issuer, ClientID, ClientSecret string
	Origin                         string // this site's own address
	Key                            []byte // signs cookies
}

type User struct{ Subject, Name string }

type Service struct {
	Config
	key []byte
	now func() time.Time
}

type session struct {
	Subject, Name string
	Expires       int64
}

func New(c Config) (*Service, error) {
	if len(c.Key) < 32 {
		return nil, errors.New("session key must be at least 32 bytes")
	}
	if c.ClientID == "" || c.ClientSecret == "" {
		return nil, errors.New("client id and secret are required")
	}
	for name, address := range map[string]string{"origin": c.Origin, "issuer": c.Issuer} {
		u, err := url.Parse(address)
		if err != nil || u.Host == "" || u.Path != "" || u.RawQuery != "" || u.Fragment != "" || u.User != nil ||
			(u.Scheme != "https" && (u.Scheme != "http" || (u.Hostname() != "localhost" && u.Hostname() != "127.0.0.1"))) {
			return nil, errors.New(name + " must be an https address without a path")
		}
	}
	return &Service{Config: c, key: c.Key, now: time.Now}, nil
}

// User returns who is signed in.
func (s *Service) User(r *http.Request) (User, bool) {
	var v session
	if !s.readCookie(r, sessionCookie, &v) || s.now().Unix() >= v.Expires {
		return User{}, false
	}
	return User{Subject: v.Subject, Name: v.Name}, true
}

// SetSession signs u in for an hour.
func (s *Service) SetSession(w http.ResponseWriter, u User) {
	s.setCookie(w, sessionCookie, sessionSeconds, session{
		Subject: u.Subject, Name: u.Name, Expires: s.now().Unix() + sessionSeconds,
	})
}

func (s *Service) setCookie(w http.ResponseWriter, name string, seconds int, v any) {
	b, err := json.Marshal(v)
	if err != nil {
		panic(err) // only plain structs of strings and numbers get here
	}
	payload := base64.RawURLEncoding.EncodeToString(b)
	http.SetCookie(w, cookie(name, payload+"."+s.sign(name, payload), seconds))
}

func (s *Service) readCookie(r *http.Request, name string, v any) bool {
	c, err := r.Cookie(name)
	if err != nil {
		return false
	}
	payload, signature, _ := strings.Cut(c.Value, ".")
	if !hmac.Equal([]byte(signature), []byte(s.sign(name, payload))) {
		return false
	}
	b, err := base64.RawURLEncoding.DecodeString(payload)
	return err == nil && json.Unmarshal(b, v) == nil
}

// sign also covers the cookie's name, so one can't be passed off as another, and
// whose sign-in it is, because a subject means nothing at another issuer.
func (s *Service) sign(name, payload string) string {
	m := hmac.New(sha256.New, s.key)
	fmt.Fprintf(m, "%q %q %q %q", name, s.Issuer, s.ClientID, payload)
	return base64.RawURLEncoding.EncodeToString(m.Sum(nil))
}

func clearCookie(w http.ResponseWriter, name string) { http.SetCookie(w, cookie(name, "", -1)) }

func cookie(name, value string, seconds int) *http.Cookie {
	return &http.Cookie{
		Name: name, Value: value, Path: "/", MaxAge: seconds,
		Secure: true, HttpOnly: true, SameSite: http.SameSiteLaxMode,
	}
}
