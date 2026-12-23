package web

import (
	"bytes"
	"fmt"
	"html/template"
	"io/fs"
	"net/http"
	"strings"
	"time"

	"bndspace-playground/internal/apps"
	"bndspace-playground/internal/signin"
)

const yearSeconds = 365 * 24 * 3600

type page struct {
	Lang, OtherLang, Theme string
	T                      map[string]string
	Apps                   []pageApp
	Notice                 string // a message, already translated
	SignIn                 bool   // sign-in is available
	User, AccountURL       string // User is empty when signed out
}

type pageApp struct {
	ID, Name, Description, URL, Shape string
	Orbit                             int
	Open                              bool
}

func lobby(c Config) (http.HandlerFunc, error) {
	source, err := fs.ReadFile(c.Dist, "index.html")
	if err != nil {
		return nil, fmt.Errorf("the frontend is not built: %w", err)
	}
	tmpl, err := template.New("index").Option("missingkey=error").Parse(string(source))
	if err != nil {
		return nil, err
	}
	return func(w http.ResponseWriter, r *http.Request) {
		if lang := r.URL.Query().Get("lang"); messages[lang] != nil {
			// Only a preference, so it may work without HTTPS too.
			// nosemgrep: go.lang.security.audit.net.cookie-missing-secure.cookie-missing-secure
			http.SetCookie(w, &http.Cookie{Name: "lang", Value: lang, Path: "/", MaxAge: yearSeconds, SameSite: http.SameSiteLaxMode, HttpOnly: true})
			http.Redirect(w, r, "/", http.StatusSeeOther)
			return
		}
		lang := language(r)
		p := page{Lang: lang, OtherLang: "en", Theme: theme(r), T: messages[lang]}
		if lang == "en" {
			p.OtherLang = "zh-CN"
		}
		for _, a := range c.Apps {
			p.Apps = append(p.Apps, pageApp{
				ID: a.ID, Name: in(lang, a.Name), Description: in(lang, a.Description),
				URL: a.URL, Shape: a.Shape, Orbit: a.Orbit, Open: a.Status == apps.Open,
			})
		}
		if c.SignIn != nil {
			p.SignIn, p.AccountURL = true, c.SignIn.AccountURL()
			user, _ := c.SignIn.User(r)
			p.User = user.Name
			switch notice := r.URL.Query().Get("notice"); notice {
			case signin.NoticeUnavailable, signin.NoticeCancelled, signin.NoticeFailed:
				p.Notice = p.T[notice]
			}
		}
		var b bytes.Buffer
		if err := tmpl.Execute(&b, p); err != nil {
			http.Error(w, "Internal Server Error", http.StatusInternalServerError)
			return
		}
		h := w.Header()
		h.Set("Content-Type", "text/html; charset=utf-8")
		// no-store stops browsers keeping the page for Back, so use it only when the
		// page has a username, which must be gone after signing out.
		h.Set("Cache-Control", "private, no-cache")
		if p.User != "" {
			h.Set("Cache-Control", "no-store")
		}
		h.Set("Vary", "Cookie, Accept-Language")
		_, _ = b.WriteTo(w)
	}, nil
}

func in(lang string, t apps.Text) string {
	if lang == "en" {
		return t.En
	}
	return t.Zh
}

func language(r *http.Request) string {
	if c, err := r.Cookie("lang"); err == nil && messages[c.Value] != nil {
		return c.Value
	}
	// ponytail: takes languages in the order given and ignores q values,
	// because browsers already send them in order of preference.
	for tag := range strings.SplitSeq(r.Header.Get("Accept-Language"), ",") {
		switch tag = strings.ToLower(strings.TrimSpace(tag)); {
		case strings.HasPrefix(tag, "zh"):
			return "zh-CN"
		case strings.HasPrefix(tag, "en"):
			return "en"
		}
	}
	return "zh-CN"
}

// theme is the visitor's choice, or empty to follow the device.
func theme(r *http.Request) string {
	if c, err := r.Cookie("theme"); err == nil && (c.Value == "day" || c.Value == "night") {
		return c.Value
	}
	return ""
}

// colours is a stylesheet because the security policy refuses inline styles.
// Parse has checked both values.
func colours(list []apps.App) http.HandlerFunc {
	var b strings.Builder
	for _, a := range list {
		if a.Status == apps.Open {
			fmt.Fprintf(&b, "[data-id=%q]{--app:%s}\n", a.ID, a.Colour)
		}
	}
	css := b.String()
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "public, max-age=300")
		http.ServeContent(w, r, "apps.css", time.Time{}, strings.NewReader(css))
	}
}
