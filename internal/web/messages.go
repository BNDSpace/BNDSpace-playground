package web

// messages holds every string on the page, by language.
var messages = map[string]map[string]string{
	"zh-CN": {
		"description":   "BNDSpace 的大厅，所有应用都从这里出发。",
		"apps":          "应用",
		"otherLanguage": "English",
		"switchTheme":   "切换白天和夜晚",
		"hintStill":     "BNDSpace 的大厅。选一颗星球出发。",
		"hintLive":      "BNDSpace 的大厅。选一颗星球出发，在沙子上画两笔，或者点点太阳。",
	},
	"en": {
		"description":   "The BNDSpace lobby. Every app starts here.",
		"apps":          "Apps",
		"otherLanguage": "中文",
		"switchTheme":   "Switch between day and night",
		"hintStill":     "The BNDSpace lobby. Pick a planet.",
		"hintLive":      "The BNDSpace lobby. Pick a planet, draw in the sand, or tap the sun.",
	},
}
