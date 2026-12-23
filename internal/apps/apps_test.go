package apps

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
)

func TestDefault(t *testing.T) {
	list, err := Default()
	if err != nil {
		t.Fatal(err)
	}
	want := []struct{ id, status, url, colour, shape string }{
		{"bbs", "open", "https://bbs.bndspace.cn", "#c23a2b", "bubble"},
		{"bndsphere", "open", "https://bndspace.cn", "#0b56b8", "layers"},
		{"next", "forming", "", "", "pebbles"},
	}
	if len(list) != len(want) {
		t.Fatalf("got %d apps, want %d", len(list), len(want))
	}
	for i, w := range want {
		a := list[i]
		if a.ID != w.id || a.Status != w.status || a.URL != w.url || a.Colour != w.colour || a.Shape != w.shape || a.Orbit != i+1 {
			t.Errorf("app %d = %+v, want %+v on orbit %d", i, a, w, i+1)
		}
	}
}

// entry is a valid open app; change overwrites or, with nil, removes fields.
func entry(orbit int, change map[string]any) map[string]any {
	e := map[string]any{
		"id":          fmt.Sprintf("app-%d", orbit),
		"name":        map[string]any{"zh": "名字", "en": "Name"},
		"description": map[string]any{"zh": "说明", "en": "About"},
		"status":      "open",
		"url":         "https://example.com",
		"colour":      "#0b56b8",
		"shape":       "layers",
		"orbit":       orbit,
	}
	for k, v := range change {
		if v == nil {
			delete(e, k)
		} else {
			e[k] = v
		}
	}
	return e
}

func parse(t *testing.T, entries ...map[string]any) ([]App, error) {
	t.Helper()
	b, err := json.Marshal(entries)
	if err != nil {
		t.Fatal(err)
	}
	return Parse(b)
}

func TestParseSortsByOrbit(t *testing.T) {
	list, err := parse(t, entry(3, nil), entry(1, nil), entry(2, nil))
	if err != nil {
		t.Fatal(err)
	}
	for i, a := range list {
		if a.Orbit != i+1 {
			t.Errorf("position %d has orbit %d", i, a.Orbit)
		}
	}
}

func TestParseRejects(t *testing.T) {
	type m = map[string]any
	seven := []map[string]any{}
	for i := 1; i <= 7; i++ {
		seven = append(seven, entry(i, nil))
	}
	cases := map[string]struct {
		entries []map[string]any
		message string
	}{
		"name without en":        {[]map[string]any{entry(1, m{"name": m{"zh": "名字"}})}, "name"},
		"name without zh":        {[]map[string]any{entry(1, m{"name": m{"en": "Name"}})}, "name"},
		"description without en": {[]map[string]any{entry(1, m{"description": m{"zh": "说明"}})}, "description"},
		"description without zh": {[]map[string]any{entry(1, m{"description": m{"en": "About"}})}, "description"},
		"http address":           {[]map[string]any{entry(1, m{"url": "http://example.com"})}, "url"},
		"no address":             {[]map[string]any{entry(1, m{"url": nil})}, "url"},
		"address without host":   {[]map[string]any{entry(1, m{"url": "https:///path"})}, "url"},
		"no colour":              {[]map[string]any{entry(1, m{"colour": nil})}, "colour"},
		"bad colour":             {[]map[string]any{entry(1, m{"colour": "red;}"})}, "colour"},
		"forming with address":   {[]map[string]any{entry(1, m{"status": "forming", "colour": nil})}, "forming"},
		"forming with colour":    {[]map[string]any{entry(1, m{"status": "forming", "url": nil})}, "forming"},
		"bad id":                 {[]map[string]any{entry(1, m{"id": `a"]`})}, "id"},
		"duplicate id":           {[]map[string]any{entry(1, nil), entry(2, m{"id": "app-1"})}, "id"},
		"duplicate orbit":        {[]map[string]any{entry(1, nil), entry(1, m{"id": "other"})}, "orbit"},
		"orbit 0":                {[]map[string]any{entry(0, nil)}, "orbit"},
		"orbit 7":                {[]map[string]any{entry(7, nil)}, "orbit"},
		"no shape":               {[]map[string]any{entry(1, m{"shape": nil})}, "shape"},
		"unknown status":         {[]map[string]any{entry(1, m{"status": "soon"})}, "status"},
		"unknown field":          {[]map[string]any{entry(1, m{"color": "#fff"})}, "color"},
		"seven apps":             {seven, "six"},
		"no apps":                {[]map[string]any{}, "no apps"},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := parse(t, c.entries...)
			if err == nil {
				t.Fatal("accepted")
			}
			if !strings.Contains(err.Error(), c.message) {
				t.Errorf("error %q does not mention %q", err, c.message)
			}
		})
	}
}
