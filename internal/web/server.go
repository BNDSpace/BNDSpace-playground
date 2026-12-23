// Package web serves the lobby.
package web

import (
	"io"
	"io/fs"
	"net/http"
	"strings"

	"bndspace-playground/internal/apps"
	"bndspace-playground/internal/signin"
)

type Config struct {
	Dist   fs.FS // the built frontend
	Apps   []apps.App
	SignIn *signin.Service // nil hides sign-in
}

const contentPolicy = "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"

func New(c Config) (http.Handler, error) {
	index, err := lobby(c)
	if err != nil {
		return nil, err
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /{$}", index)
	mux.HandleFunc("GET /apps.css", colours(c.Apps))
	if c.SignIn != nil {
		mux.HandleFunc("GET /signin", c.SignIn.Start)
		mux.HandleFunc("GET "+signin.CallbackPath, c.SignIn.Callback)
		mux.HandleFunc("POST /signout", c.SignIn.SignOut)
	}
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = io.WriteString(w, "ok\n")
	})
	mux.Handle("GET /assets/", files(c.Dist, "public, max-age=31536000, immutable"))
	mux.Handle("GET /stills/", files(c.Dist, "public, max-age=86400"))
	return headers(http.NewCrossOriginProtection().Handler(mux)), nil
}

func headers(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Security-Policy", contentPolicy)
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		next.ServeHTTP(w, r)
	})
}

// files serves existing files only: no folder listings, and nothing missing is
// cached.
func files(dist fs.FS, cache string) http.Handler {
	server := http.FileServerFS(dist)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		info, err := fs.Stat(dist, strings.TrimPrefix(r.URL.Path, "/"))
		if err != nil || info.IsDir() {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Cache-Control", cache)
		server.ServeHTTP(w, r)
	})
}
