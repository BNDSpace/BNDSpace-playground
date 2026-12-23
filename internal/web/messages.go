package web

// messages holds every string on the page, by language.
var messages = map[string]map[string]string{
	"zh-CN": {
		"description":        "BNDSpace 的大厅，所有应用都从这里出发。",
		"apps":               "应用",
		"otherLanguage":      "English",
		"switchTheme":        "切换白天和夜晚",
		"hintStill":          "BNDSpace 的大厅。选一颗星球出发。",
		"hintLive":           "BNDSpace 的大厅。选一颗星球出发，\n在沙子上画两笔，或者点点太阳。",
		"signIn":             "登录",
		"account":            "账号",
		"signOut":            "退出登录",
		"signin-unavailable": "暂时连不上登录服务，稍后再试。",
		"signin-cancelled":   "登录已取消。",
		"signin-failed":      "登录没有成功，请再试一次。",
	},
	"en": {
		"description":        "The BNDSpace lobby. Every app starts here.",
		"apps":               "Apps",
		"otherLanguage":      "中文",
		"switchTheme":        "Switch between day and night",
		"hintStill":          "The BNDSpace lobby. Pick a planet.",
		"hintLive":           "The BNDSpace lobby. Pick a planet,\ndraw in the sand, or tap the sun.",
		"signIn":             "Sign in",
		"account":            "Account",
		"signOut":            "Sign out",
		"signin-unavailable": "Sign-in is unavailable right now. Try again later.",
		"signin-cancelled":   "Sign-in was cancelled.",
		"signin-failed":      "Sign-in didn't work. Try again.",
	},
}
