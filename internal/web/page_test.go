package web

import (
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func get(t *testing.T, h http.Handler, target string, header ...string) (*http.Response, string) {
	t.Helper()
	r := httptest.NewRequest("GET", target, nil)
	for i := 0; i < len(header); i += 2 {
		r.Header.Set(header[i], header[i+1])
	}
	res := do(h, r)
	b, err := io.ReadAll(res.Body)
	if err != nil {
		t.Fatal(err)
	}
	return res, string(b)
}

func contains(t *testing.T, body string, want ...string) {
	t.Helper()
	for _, w := range want {
		if !strings.Contains(body, w) {
			t.Errorf("page does not contain %q", w)
		}
	}
}

func TestPage(t *testing.T) {
	files := []string{"../../frontend/index.html"}
	if _, err := os.Stat("../../frontend/dist/index.html"); err == nil {
		files = append(files, "../../frontend/dist/index.html")
	}
	for _, file := range files {
		t.Run(file, func(t *testing.T) {
			res, body := get(t, testServerWith(t, file), "/")
			if res.StatusCode != 200 || res.Header.Get("Content-Type") != "text/html; charset=utf-8" {
				t.Errorf("status %d, type %q", res.StatusCode, res.Header.Get("Content-Type"))
			}
			contains(t, body, `<html lang="zh-CN" data-theme="" data-mode="still">`, `BNDSpace Playground</h1>`)
			_, dock, found := strings.Cut(body, `id="dock"`)
			if !found {
				t.Fatal("no dock")
			}
			dock, _, _ = strings.Cut(dock, "</nav>")
			contains(t, dock, `href="https://bndspace.cn"`, `href="https://bbs.bndspace.cn"`)
			if strings.Contains(dock, "next") || strings.Contains(dock, "下一颗") {
				t.Error("the forming app has a dock button")
			}
			contains(t, body, `data-shape="pebbles"`, `data-orbit="3"`)
			if strings.Contains(body, "{{") {
				t.Error("page contains unprocessed template text")
			}
		})
	}
}

func TestPageCache(t *testing.T) {
	res, _ := get(t, testServer(t), "/")
	if got := res.Header.Get("Cache-Control"); got != "private, no-cache" {
		t.Errorf("Cache-Control %q", got)
	}
	if got := res.Header.Get("Vary"); got != "Cookie, Accept-Language" {
		t.Errorf("Vary %q", got)
	}
}

func TestLanguage(t *testing.T) {
	h := testServer(t)
	cases := []struct{ accept, cookie, lang, text string }{
		{"", "", "zh-CN", "社团和活动"},
		{"en-GB,en;q=0.9", "", "en", "Clubs and activities"},
		{"fr", "", "zh-CN", "社团和活动"},
		{"fr, en;q=0.5", "", "en", "Clubs and activities"},
		{"zh-TW,en", "", "zh-CN", "社团和活动"},
		{"en", "lang=zh-CN", "zh-CN", "社团和活动"},
		{"en", "lang=xx", "en", "Clubs and activities"},
	}
	for _, c := range cases {
		_, body := get(t, h, "/", "Accept-Language", c.accept, "Cookie", c.cookie)
		if !strings.Contains(body, `lang="`+c.lang+`"`) || !strings.Contains(body, c.text) {
			t.Errorf("accept %q, cookie %q: not in %s", c.accept, c.cookie, c.lang)
		}
	}
}

func TestSwitchLanguage(t *testing.T) {
	h := testServer(t)
	res, _ := get(t, h, "/?lang=en")
	if res.StatusCode != http.StatusSeeOther || res.Header.Get("Location") != "/" {
		t.Errorf("status %d to %q", res.StatusCode, res.Header.Get("Location"))
	}
	cookies := res.Cookies()
	if len(cookies) != 1 || cookies[0].Name != "lang" || cookies[0].Value != "en" || cookies[0].MaxAge != 365*24*3600 || cookies[0].Path != "/" {
		t.Errorf("cookies %v", cookies)
	}
	if res, _ := get(t, h, "/?lang=xx"); res.StatusCode != 200 || len(res.Cookies()) != 0 {
		t.Errorf("unknown language: status %d, cookies %v", res.StatusCode, res.Cookies())
	}
}

func TestTheme(t *testing.T) {
	h := testServer(t)
	for cookie, want := range map[string]string{
		"theme=day":        "day",
		"theme=night":      "night",
		"theme=x' onload=": "",
		"":                 "",
	} {
		_, body := get(t, h, "/", "Cookie", cookie)
		if !strings.Contains(body, ` data-theme="`+want+`"`) {
			t.Errorf("cookie %q: theme is not %q", cookie, want)
		}
	}
}

func TestMessages(t *testing.T) {
	if len(messages) != 2 {
		t.Fatalf("%d languages", len(messages))
	}
	for key := range messages["zh-CN"] {
		if messages["en"][key] == "" {
			t.Errorf("en has no %q", key)
		}
	}
	for key := range messages["en"] {
		if messages["zh-CN"][key] == "" {
			t.Errorf("zh-CN has no %q", key)
		}
	}
}

func TestAppColours(t *testing.T) {
	res, body := get(t, testServer(t), "/apps.css")
	if got := res.Header.Get("Content-Type"); got != "text/css; charset=utf-8" {
		t.Errorf("Content-Type %q", got)
	}
	contains(t, body, `[data-id="bbs"]{--app:#c23a2b}`, `[data-id="bndsphere"]{--app:#0b56b8}`)
	if strings.Contains(body, "next") {
		t.Error("the forming app has a colour")
	}
}

func TestNewNeedsPage(t *testing.T) {
	if _, err := New(Config{Dist: os.DirFS(t.TempDir())}); err == nil {
		t.Error("started without a built page")
	}
}
