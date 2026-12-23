// Package apps holds the list of apps shown in the lobby.
package apps

import (
	"bytes"
	"cmp"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"regexp"
	"slices"
)

const (
	Open    = "open"
	Forming = "forming"

	// maxApps is how many planets the scene has room for.
	maxApps = 6
)

type Text struct {
	Zh string `json:"zh"`
	En string `json:"en"`
}

type App struct {
	ID          string `json:"id"`
	Name        Text   `json:"name"`
	Description Text   `json:"description"`
	Status      string `json:"status"`
	URL         string `json:"url"`
	Colour      string `json:"colour"`
	Shape       string `json:"shape"`
	Orbit       int    `json:"orbit"` // 1 is nearest the sun
}

//go:embed apps.json
var defaultList []byte

var (
	idPattern     = regexp.MustCompile(`^[a-z][a-z0-9-]*$`)
	colourPattern = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)
)

// Default returns the list built into the program.
func Default() ([]App, error) { return Parse(defaultList) }

// Parse reads and checks a list, and sorts it by orbit.
func Parse(b []byte) ([]App, error) {
	var list []App
	d := json.NewDecoder(bytes.NewReader(b))
	d.DisallowUnknownFields()
	if err := d.Decode(&list); err != nil {
		return nil, fmt.Errorf("app list: %w", err)
	}
	if len(list) == 0 {
		return nil, errors.New("app list: no apps")
	}
	if len(list) > maxApps {
		return nil, fmt.Errorf("app list: %d apps, but the scene has room for six", len(list))
	}
	ids, orbits := map[string]bool{}, map[int]bool{}
	for _, a := range list {
		if err := a.check(); err != nil {
			return nil, fmt.Errorf("app %q: %w", a.ID, err)
		}
		if ids[a.ID] {
			return nil, fmt.Errorf("app %q: duplicate id", a.ID)
		}
		if orbits[a.Orbit] {
			return nil, fmt.Errorf("app %q: orbit %d is taken", a.ID, a.Orbit)
		}
		ids[a.ID], orbits[a.Orbit] = true, true
	}
	slices.SortFunc(list, func(a, b App) int { return cmp.Compare(a.Orbit, b.Orbit) })
	return list, nil
}

func (a App) check() error {
	switch {
	case !idPattern.MatchString(a.ID):
		return errors.New("id must be lower-case letters, digits and hyphens")
	case a.Name.Zh == "" || a.Name.En == "":
		return errors.New("name needs zh and en")
	case a.Description.Zh == "" || a.Description.En == "":
		return errors.New("description needs zh and en")
	case a.Shape == "":
		return errors.New("shape is missing")
	case a.Orbit < 1 || a.Orbit > maxApps:
		return fmt.Errorf("orbit must be 1 to %d", maxApps)
	}
	switch a.Status {
	case Forming:
		if a.URL != "" || a.Colour != "" {
			return errors.New("a forming app has no url or colour")
		}
	case Open:
		u, err := url.Parse(a.URL)
		if err != nil || u.Scheme != "https" || u.Hostname() == "" {
			return errors.New("url must be a full https address")
		}
		if !colourPattern.MatchString(a.Colour) {
			return errors.New("colour must look like #0b56b8")
		}
	default:
		return fmt.Errorf("unknown status %q", a.Status)
	}
	return nil
}
