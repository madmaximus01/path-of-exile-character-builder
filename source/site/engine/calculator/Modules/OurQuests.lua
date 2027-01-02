-- The campaign's quest rewards as settings, all on until a page says otherwise. the calculator had these itself until its commit
-- of 19 Dec 2026 (#2951), which made them passives of its tree a build must hold; our builds do not list those, so without this
-- every planned build lost 100 Spirit, 10% to each elemental resistance and the rest. The list and the code are Path of
-- Building's own from before (MIT, Copyright (c) 2016 David Gowor), the names of the settings as well: calc.js sends them for a
-- character brought in from the game (headless.lua questRewardsFromPassives takes that character's own quest passives off the
-- tree, so nothing counts twice). The lines are the game's of 1.0.1 (its passive tree has the same ones, 25 Dec 2026).
-- tools/eng_patch.py copies this file to Modules/OurQuests.lua; OurConfig.lua loads it.
local configSettings = ...
data.questRewards = {
	{
		["Act"] = 1,
		["Description"] = "Act 1",
		["Area"] = "Clearfell",
		["Info"] = "Beira",
		["Stat"] = "+10% to Cold Resistance",
		["AreaLevel"] = 2,
		["useConfig"] = true
	},
	{
		["Act"] = 1,
		["Description"] = "Act 1",
		["Area"] = "Hunting Grounds",
		["Info"] = "Crowbell",
		["Stat"] = "+2 Weapon Set Passive Skill Points",
		["questPoints"] = 2,
		["AreaLevel"] = 10,
		["useConfig"] = false
	},
	{
		["Act"] = 1,
		["Description"] = "Act 1",
		["Area"] = "Freythorn",
		["Info"] = "King In The Mists",
		["Stat"] = "+30 to Spirit",
		["AreaLevel"] = 11,
		["useConfig"] = true
	},
	{
		["Act"] = 1,
		["Description"] = "Act 1",
		["Area"] = "Ogham Farmlands",
		["Info"] = "Una's Lute",
		["Stat"] = "+2 Weapon Set Passive Skill Points",
		["questPoints"] = 2,
		["AreaLevel"] = 12,
		["useConfig"] = false
	},
	{
		["Act"] = 1,
		["Description"] = "Act 1",
		["Area"] = "Ogham Manor",
		["Info"] = "Candlemass",
		["Stat"] = "+20 to maximum Life",
		["AreaLevel"] = 15,
		["useConfig"] = true
	},
	{
		["Act"] = 2,
		["Description"] = "Act 2",
		["Area"] = "Keth",
		["Info"] = "Kabala",
		["Stat"] = "+2 Weapon Set Passive Skill Points",
		["questPoints"] = 2,
		["AreaLevel"] = 25,
		["useConfig"] = false
	},
	{
		["Act"] = 2,
		["Description"] = "Act 2",
		["Area"] = "Valley of the Titans",
		["Info"] = "Medallion",
		["Options"] = {
			"30% increased Charm Charges Gained\n\t+1 Charm Slot",
			"30% increased Charm Effect Duration\n\t+1 Charm Slot",
		},
		["AreaLevel"] = 26,
		["useConfig"] = true
	},
	{
		["Act"] = 2,
		["Description"] = "Act 2",
		["Area"] = "Deshar",
		["Info"] = "The Final Letter",
		["Stat"] = "+2 Weapon Set Passive Skill Points",
		["questPoints"] = 2,
		["AreaLevel"] = 28,
		["useConfig"] = false
	},
	{
		["Act"] = 2,
		["Description"] = "Act 2",
		["Area"] = "Spires of Deshar",
		["Info"] = "Sisters of Garukhan Shrine",
		["Stat"] = "+10% to Lightning Resistance",
		["AreaLevel"] = 30,
		["useConfig"] = true
	},
	{
		["Act"] = 3,
		["Description"] = "Act 3",
		["Area"] = "Jungle Ruins",
		["Info"] = "Mighty Silverfist",
		["Stat"] = "+2 Weapon Set Passive Skill Points",
		["questPoints"] = 2,
		["AreaLevel"] = 34,
		["useConfig"] = false
	},
	{
		["Act"] = 3,
		["Description"] = "Act 3",
		["Area"] = "Azak Bog",
		["Info"] = "Ignagduk",
		["Stat"] = "+30 to Spirit",
		["AreaLevel"] = 36,
		["useConfig"] = true
	},
	{
		["Act"] = 3,
		["Description"] = "Act 3",
		["Area"] = "Venom Crypts",
		["Info"] = "Venom Draught",
		["Options"] = {
			"25% increased Stun Threshold",
			"30% increased Elemental Ailment Threshold",
			"25% increased Mana Regeneration Rate",
		},
		["AreaLevel"] = 35,
		["useConfig"] = true
	},
	{
		["Act"] = 3,
		["Description"] = "Act 3",
		["Area"] = "Jiquani's Machinarium",
		["Info"] = "Blackjaw",
		["Stat"] = "+10% to Fire Resistance",
		["AreaLevel"] = 37,
		["useConfig"] = true
	},
	{
		["Act"] = 3,
		["Description"] = "Act 3",
		["Area"] = "Aggorat",
		["Info"] = "Blood Sacrifice",
		["Stat"] = "+2 Weapon Set Passive Skill Points",
		["questPoints"] = 2,
		["AreaLevel"] = 44,
		["useConfig"] = false
	},
	{
		["Act"] = 4,
		["Description"] = "Act 4",
		["Area"] = "Isle Of Kin",
		["Info"] = "Blind Beast",
		["Stat"] = "+2 Weapon Set Passive Skill Points",
		["questPoints"] = 2,
		["AreaLevel"] = 51,
		["useConfig"] = false
	},
	{
		["Act"] = 4,
		["Description"] = "Act 4",
		["Area"] = "Eye of Hinekora",
		["Info"] = "Silent Hall",
		["Stat"] = "5% increased Maximum Mana",
		["AreaLevel"] = 51,
		["useConfig"] = true
	},
	{
		["Act"] = 4,
		["Description"] = "Act 4",
		["Area"] = "Eye of Hinekora",
		["Info"] = "Tribal Medicine",
		["Options"] = {
			"30% increased Global Armour, Evasion and Energy Shield",
			"+15% of Armour also applies to Elemental Damage\n\tGain Deflection Rating equal to 12% of Evasion Rating\n\t12% faster start of Energy Shield Recharge",
		},
		["AreaLevel"] = 51,
		["useConfig"] = true
	},
	{
		["Act"] = 4,
		["Description"] = "Act 4",
		["Area"] = "Halls Of The Dead",
		["Info"] = "Tawhoa's Test",
		["Options"] = {
			"+5 to Dexterity",
			"+5% to Lightning Resistance",
		},
		["AreaLevel"] = 52,
		["useConfig"] = true
	},
	{
		["Act"] = 4,
		["Description"] = "Act 4",
		["Area"] = "Halls Of The Dead",
		["Info"] = "Tasalio's Test",
		["Options"] = {
			"+5 to Intelligence",
			"+5% to Cold Resistance",
		},
		["AreaLevel"] = 52,
		["useConfig"] = true
	},
	{
		["Act"] = 4,
		["Description"] = "Act 4",
		["Area"] = "Halls Of The Dead",
		["Info"] = "Ngamahu's Test",
		["Options"] = {
			"+5 to Strength",
			"+5% to Fire Resistance",
		},
		["AreaLevel"] = 52,
		["useConfig"] = true
	},
	{
		["Act"] = 4,
		["Description"] = "Act 4",
		["Area"] = "Trial Of The Ancestors",
		["Info"] = "Hinekora",
		["Stat"] = "+2 Weapon Set Passive Skill Points",
		["questPoints"] = 2,
		["AreaLevel"] = 51,
		["useConfig"] = false
	},
	{
		["Act"] = 4,
		["Description"] = "Act 4",
		["Area"] = "Abandoned Prison",
		["Info"] = "Goddess of Justice",
		["Options"] = {
			"30% increased Life Recovery from Flasks",
			"30% increased Mana Recovery from Flasks",
		},
		["AreaLevel"] = 51,
		["useConfig"] = true
	},
	{
		["Act"] = 5,
		["Description"] = "Interlude 1",
		["Area"] = "Wolvenhold",
		["Info"] = "Oswin",
		["Stat"] = "+2 Weapon Set Passive Skill Points",
		["questPoints"] = 2,
		["AreaLevel"] = 64,
		["useConfig"] = false
	},
	{
		["Act"] = 5,
		["Description"] = "Interlude 2",
		["Area"] = "Khari Bazaar",
		["Info"] = "Clearing The Way",
		["Stat"] = "+2 Weapon Set Passive Skill Points",
		["questPoints"] = 2,
		["AreaLevel"] = 61,
		["useConfig"] = false
	},
	{
		["Act"] = 5,
		["Description"] = "Interlude 2",
		["Area"] = "Khari Crossing",
		["Info"] = "Molten Shrine",
		["Stat"] = "5% increased maximum Life",
		["AreaLevel"] = 61,
		["useConfig"] = true
	},
	{
		["Act"] = 5,
		["Description"] = "Interlude 3",
		["Area"] = "Kriar Village",
		["Info"] = "Lythara",
		["Stat"] = "+40 to Spirit",
		["AreaLevel"] = 61,
		["useConfig"] = true
	},
	{
		["Act"] = 5,
		["Description"] = "Interlude 3",
		["Area"] = "Howling Caves",
		["Info"] = "Abominable Yeti",
		["Stat"] = "+2 Weapon Set Passive Skill Points",
		["questPoints"] = 2,
		["AreaLevel"] = 62,
		["useConfig"] = false
	},
	{
		["Act"] = 6,
		["Description"] = "Epilog",
		["Area"] = "Kingsmarch",
		["Info"] = "Siege Of Oriath",
		["Stat"] = "+2 Weapon Set Passive Skill Points",
		["questPoints"] = 2,
		["AreaLevel"] = 62,
		["useConfig"] = false
	},
}

local function questModsRewards(source, line, modList)
	local strippedLine = StripEscapes(line):gsub("^[%s?]+", ""):gsub("[%s?]+$", "")
	local mods, extra = modLib.parseMod(strippedLine)

	if mods and not extra then
		for i = 1, #mods do
			local mod = mods[i]

			if mod then
				mod = modLib.setSource(mod, source)
				modList:AddMod(mod)
			end
		end
	end
end

local function addQuestModsRewardsConfigOptions(configSettings)
	table.insert(configSettings, { section = "Quest Rewards", col = 3 })

	-- Loop through sections of line to apply multiple mods
	local function applyModsFromString(source, str, modList)
		for line in tostring(str):gmatch("[^\r\n]+") do
			if line ~= "" then
				questModsRewards(source, line, modList)
			end
		end
	end

	for _, quest in ipairs(data.questRewards) do
		if quest.useConfig == false then
			goto continue
		end
		local key = "quest" .. quest.Description .. quest.Area .. quest.Info
		-- (two or three rewards of one area had one name: "Act 4: Halls Of The Dead" stood there three times, 28 Dec 2026)
		local twin
		for _, other in ipairs(data.questRewards) do twin = twin or other ~= quest and other.useConfig ~= false and other.Description == quest.Description and other.Area == quest.Area end
		local label = string.format("%s: %s", quest.Description, quest.Area) .. (twin and ", " .. quest.Info or "")
		local source = string.format("Quest:%s: %s", quest.Description, quest.Area)
		if quest.Stat then
			table.insert(configSettings, {
				var = key,
				label = label,
				type = "check",
				defaultState = true,
				tooltip = "^x88FFFF" .. quest.Info .. "^7\n" .. quest.Stat,
				apply = function(val, modList, enemyModList)
					applyModsFromString(source, quest.Stat, modList)
				end
			})
		elseif quest.Options then
			local listOptions = { { label = "^1Nothing^7", val = "None" } }
			for _, option in ipairs(quest.Options) do
				table.insert(listOptions, { label = option, val = option })
			end
			table.insert(configSettings, {
				var = key,
				label = label,
				type = "list",
				list = listOptions,
				defaultIndex = 1,
				tooltip = "^x88FFFF" .. quest.Info .. "^7\nOne of the following:\n" .. table.concat(quest.Options, "\n"),
				apply = function(val, modList, enemyModList)
				if val == "None" then
					return
				end
				applyModsFromString(source, val, modList)
				end
			})
		end
		::continue::
	end
end

addQuestModsRewardsConfigOptions(configSettings)
