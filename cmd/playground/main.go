// Command playground serves the BNDSpace lobby.
package main

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"bndspace-playground/internal/apps"
	"bndspace-playground/internal/signin"
	"bndspace-playground/internal/web"
)

func main() {
	if err := run(); err != nil {
		slog.Error("stopped", "error", err)
		os.Exit(1)
	}
}

func run() error {
	list, err := appList(os.Getenv("APPS_FILE"))
	if err != nil {
		return err
	}
	login, err := signIn()
	if err != nil {
		return err
	}
	handler, err := web.New(web.Config{
		SignIn: login,
		Dist:   os.DirFS(cmp.Or(os.Getenv("DIST_DIR"), "frontend/dist")),
		Apps:   list,
	})
	if err != nil {
		return err
	}
	server := &http.Server{
		Addr:              cmp.Or(os.Getenv("ADDR"), ":8080"),
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       2 * time.Minute,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	failed := make(chan error, 1)
	go func() { failed <- server.ListenAndServe() }()
	slog.Info("listening", "address", server.Addr)
	select {
	case err := <-failed:
		return err
	case <-ctx.Done():
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := server.Shutdown(ctx); err != nil && !errors.Is(err, context.DeadlineExceeded) {
		return err
	}
	return nil
}

// signIn is off when nothing is configured. Half a configuration is a mistake.
func signIn() (*signin.Service, error) {
	values, missing := map[string]string{}, []string{}
	for _, name := range []string{"OIDC_ISSUER", "OIDC_CLIENT_ID", "OIDC_CLIENT_SECRET", "SESSION_KEY", "ORIGIN"} {
		value := os.Getenv(name)
		if file := os.Getenv(name + "_FILE"); value == "" && file != "" {
			b, err := os.ReadFile(file)
			if err != nil {
				return nil, err
			}
			value = strings.TrimSpace(string(b))
		}
		if value == "" {
			missing = append(missing, name)
		} else {
			values[name] = value
		}
	}
	if len(values) == 0 {
		return nil, nil
	}
	if len(missing) > 0 {
		return nil, fmt.Errorf("sign-in needs %s", strings.Join(missing, ", "))
	}
	return signin.New(signin.Config{
		Issuer: values["OIDC_ISSUER"], ClientID: values["OIDC_CLIENT_ID"], ClientSecret: values["OIDC_CLIENT_SECRET"],
		Origin: values["ORIGIN"], Key: []byte(values["SESSION_KEY"]),
	})
}

// appList reads another list for testing, or the built-in one.
func appList(file string) ([]apps.App, error) {
	if file == "" {
		return apps.Default()
	}
	b, err := os.ReadFile(file)
	if err != nil {
		return nil, err
	}
	return apps.Parse(b)
}
