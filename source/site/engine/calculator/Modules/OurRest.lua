-- What was left of the game's data once items, gems and passives were done (27 Dec 2026): monsters, settings, bases, sockets, the enemy.
-- Loaded in parts by tools/eng_hooks_rest.py and config.lua, like items2.lua.
local part, L = ...

-- Beasts and spectres: the attacks the calculator has no data for (tools/monster_skills.py), and what a monster has by itself that its list of
-- monsters left as a remark
if part == "monsters" then
	local data, mod, flag = L.data, L.mod, L.flag
	local INC = {
		-- (the calculator keeps this number with a skill, and a monster's own never got there)
		["active_skill_attack_speed_+%_final"] = function(n) return { mod("Speed", "MORE", n, ModFlag.Attack) } end,
		["elemental_ailment_magnitude_+%"] = function(n) return { mod("AilmentMagnitude", "INC", n, 0, KeywordFlag.Ignite), mod("EnemyShockMagnitude", "INC", n), mod("EnemyChillMagnitude", "INC", n) } end,
		-- (a third each on average)
		["non_skill_base_all_damage_%_to_gain_as_random_element"] = function(n) return { mod("DamageGainAsFire", "BASE", n / 3), mod("DamageGainAsCold", "BASE", n / 3), mod("DamageGainAsLightning", "BASE", n / 3) } end,
		["non_skill_base_physical_damage_%_to_convert_to_lightning"] = function(n) return { mod("PhysicalDamageConvertToLightning", "BASE", n) } end,
		-- (the list kept the first of four)
		["all_damage_can_shock"] = function() return { flag("ColdCanShock"), flag("FireCanShock"), flag("ChaosCanShock") } end,
		["all_damage_can_freeze"] = function() return { flag("LightningCanFreeze"), flag("FireCanFreeze"), flag("ChaosCanFreeze") } end,
	}
	for id, stats in pairs(L.stats) do
		for _, s in ipairs(data.minions[id] and stats or {}) do
			for _, m in ipairs(INC[s[1]] and INC[s[1]](s[2]) or {}) do table.insert(data.minions[id].modList, m) end
		end
	end
	-- (a skill of several levels whose rows after the first are not repeated in the game's tables: Snipe's 265%, a fire rune's 7% to be critical)
	for _, f in ipairs({ "RisenArbalestSnipe", "FireRuneFireDjinn" }) do
		local lv = data.skills[f] and data.skills[f].levels or { }
		for i = 2, #lv do for _, k in ipairs({ "baseMultiplier", "critChance" }) do lv[i][k] = lv[i][k] or lv[1][k] end end
	end
	-- (one level and forty rows of numbers: it was held at the first, 6 to 9 damage. Its first row grows with the minion's level, as the other Commands do)
	local roar = data.skills.ShatteringRoarSkeletalBruteMinion
	if roar and #roar.levels == 1 then roar.statSets[1].levels = { { 0.80000001192093, 1.2000000476837, statInterpolation = { 3, 3 }, actorLevel = 1 } } end
	-- (out of its own list: they would come in between the others there, whose places are what a pick goes by)
	for id, list in pairs(L.attacks) do
		local m, ours = data.minions[id], { }
		if m then
			for _, k in ipairs(list) do ours[k] = true end
			for i = #m.skillList, 1, -1 do if ours[m.skillList[i]] then table.remove(m.skillList, i) end end
			m.ourSkills = list
		end
	end
end

if part == "rules" then
end

-- Settings whose help said something the game does not (its own keyword help), or that showed another default than the one worked with. L: the list
if part == "config" then
	local onslaught = "Onslaught gives 20% increased Skill Speed and 10% increased Movement Speed."
	local low = "You are on Low %s at 35%% of your maximum or less.%s"
	local SAYS = {
		buffOnslaught = onslaught, minionBuffOnslaught = onslaught,
		multiplierTailwind = "Each gives 1% increased Movement Speed, 2% increased Skill Speed and 10% increased Evasion Rating, and prevents 1% of the Damage of Deflected Hits. 10 at most.",
		conditionLowMana = low:format("Mana", " On by itself when 65% or more of it is reserved."),
		conditionLowEnergyShield = low:format("Energy Shield", ""),
		multiplierWarcryPower = "How strong the enemies near you are together: 1 for a normal one, 2 for a magic one, 5 for a rare one and 20 for a unique one or a boss. Left empty: 20 against a boss.",
		conditionNoLifeFlaskUsesLeft = "Has your Life Flask too few Charges left for a use?",
		TotalTotemLife = "The Life of your Totems that is taken before yours.",
		conditionEnemyDebilitated = "It deals 10% less damage and moves 20% slower.",
		-- (28 Dec 2026: "-20% Less Accuracy", words with a letter missing, another program's name)
		conditionEnemyMaimed = "Lines about Maimed enemies then count. A Maimed enemy moves 30% slower and has 15% reduced Evasion Rating.",
		conditionEnemyBlinded = "Lines about Blinded enemies then count. A Blinded enemy has 20% less Accuracy Rating and 20% less Evasion Rating.",
		multiplierDifferentAmmoFired = "How many different kinds of Ammunition you fired in the past 10 seconds. Left empty, 1 is counted.",
		multiplierDifferentGrenadeFired = "How many different kinds of Grenade you fired in the past 10 seconds. Left empty, 1 is counted.",
		multiplierCurseExpiredOnEnemy = "How much of your Curse's time on the enemy is over, in percent. Lines that go by it say from which percentage they count. Left empty, 0 is counted.",
		decayInflictedPerSecond = "Decay put on the enemy each second by what is not worked out here, such as Herald of Chayula or allies. It is added to the Decay of your own Skills when working out how long the enemy has Decay.",
	}
	-- (the keyword help of Exposure: half on a Unique monster, and the enemy is one unless the player says otherwise)
	for _, el in ipairs({ "Fire", "Cold", "Lightning" }) do SAYS["conditionEnemy" .. el .. "Exposure"] = "It lowers the enemy's " .. el .. " Resistance by 30%, or by 15% if the enemy is Unique or a boss." end
	for _, v in ipairs(L) do
		if SAYS[v.var] then v.tooltip = SAYS[v.var] end
		if v.var == "conditionEnemyCriticalWeakness" and not v.label:find("?", 1, true) then v.label = v.label .. "?" end
		if v.var == "cooldownMode" then for i, x in ipairs(v.list) do if x.val == "AVERAGE" then v.defaultIndex = i end end end
	end
end

-- Bases that share a name (28 Dec 2026): 38 names stand for two to six bases with other numbers ("Runemastered Warding Quarterstaff": 47 to 78 at 1.6
-- attacks a second, the same at 1.4, 78 to 129 at 1.4). the calculator's own file says which by its id. For every other text it went by the
-- implicit lines and by what the item requires, then took the first: a pasted armour with "reduced Attribute Requirements" came out as another one.
-- ourBase(text) -> the text with that id in it where something settles it, and what to tell the player where nothing does:
--   the id a guide gives (eng_engine.py and engine_host.js write "Our Numbers:"), the item's own numbers, its implicit lines, what its modifiers raise;
--   a base 1.0 retired (its id has "Cruel" in it) only for an item copied in the game whose numbers are that base's.
-- A guide's unique that is Runeforged or Runemastered has the unique's name only: its id or its Runic Ward tells (12 builds had none counted).
if part == "bases" then
	local data = L.data
	local crafts = LoadModule("Data/VerisiumCrafts")
	local ARMOUR, WEAPON = { "Armour", "Evasion", "EnergyShield", "Ward" }, { "PhysicalMin", "PhysicalMax", "AttackRate", "CritChance" }
	local function bare(line) return (line:gsub("{[^}]*}", ""):gsub(" %(implicit%)$", "")) end
	-- a line without its numbers, and its first number (or range)
	local function shape(line) return (bare(line):lower():gsub("%(%-?[%d%.]+%-%-?[%d%.]+%)", "#"):gsub("%d[%d%.]*", "#"):gsub("[%+%s]", "")) end
	local function span(line)
		local lo, hi = bare(line):match("%((%-?[%d%.]+)%-(%-?[%d%.]+)%)")
		lo = lo or bare(line):match("%-?%d[%d%.]*")
		return tonumber(lo) or 0, tonumber(hi or lo) or 0
	end
	local function same(line, own)
		if shape(line) ~= shape(own) then return false end
		local lo, hi, n = span(own)
		n = span(line)
		return lo == hi or n >= math.min(lo, hi) and n <= math.max(lo, hi) * 1.5
	end
	local function retired(base) return base.id:find("Cruel", 1, true) ~= nil end
	local function current(list)
		local out = {}
		for _, b in ipairs(list) do if not retired(b) then out[#out + 1] = b end end
		return #out > 0 and out or list
	end
	-- the lines of a text, the place of its base's name, and that name
	local function parts(raw)
		local lines, at = {}, nil
		for l in raw:gmatch("[^\r\n]+") do lines[#lines + 1] = l:gsub("^%s+", ""):gsub("%s+$", "") end
		for i, l in ipairs(lines) do if l:match("^Rarity:") then at = i break end end
		if not at then return end
		local two = lines[at]:lower():match("rare") or lines[at]:lower():match("unique")
		for i = at + (two and 2 or 1), at + 1, -1 do
			local l = lines[i]
			if l and data.itemBasesByName[l:gsub("^Superior ", "")] then return lines, i, (l:gsub("^Superior ", "")) end
		end
		if two or not lines[at + 1] then return end
		-- a magic item has its base inside its name: the longest that fits
		local l, best = lines[at + 1], nil
		for name in pairs(data.itemBasesByName) do if l:find(name, 1, true) and #name > #(best or "") then best = name end end
		return lines, at + 1, best
	end
	-- the text as it reads with one certain base: its name, its id, and for what a guide lists its implicit lines too
	local function on(lines, at, name, base, guide)
		local out, imp, was = {}, nil, data.itemBasesByName[name][1]
		for i, l in ipairs(lines) do
			if i == at then
				local s, e = l:find(name, 1, true)
				out[#out + 1] = l:sub(1, s - 1) .. base.name .. l:sub(e + 1)
				out[#out + 1] = "Base Type Id: " .. base.id
			elseif not l:match("^Base Type Id:") then
				out[#out + 1] = l
				if l:match("^Implicits: %d+") then imp = #out end
			end
		end
		if not guide then return table.concat(out, "\n") end
		local n = imp and tonumber(out[imp]:match("%d+")) or 0
		if base ~= was and base.name ~= was.name then      -- (the plain base's own lines, where the other does not have them)
			for _, own in ipairs(was.implicitLines) do
				local keep = false
				for _, l in ipairs(base.implicitLines) do if l == own then keep = true end end
				for i = #out, at + 2, -1 do
					if not keep and same(out[i], own) then
						if imp and i > imp and i <= imp + n then n = n - 1 end
						table.remove(out, i)
						break
					end
				end
			end
		end
		local put = {}
		for _, own in ipairs(base.implicitLines) do
			local has = own:match("^Has %d+ Sockets?$") or own:match("Charm Slot") or own == "Bejewelled"
			for _, p in ipairs(imp and {} or { "^Grants Skill", "^Used when", "Modifiers? allowed", "Maximum Quality", "^Can roll", "^Catalysts can", "Item Rarity" }) do has = has or own:match(p) end      -- (as tools/base_lines.py)
			for i = at + 2, #out do has = has or same(out[i], own) end
			if not has then put[#put + 1] = own end
		end
		local to = imp or at + 1
		if not imp then for i = at + 2, #out do if out[i]:match("^Quality: ") or out[i]:match("^Sockets: ") or out[i]:match("^Rune: ") then to = i end end end
		for i = #put, 1, -1 do table.insert(out, to + 1, put[i]) end
		if imp then out[imp] = "Implicits: " .. n + #put end
		return table.concat(out, "\n")
	end
	local function numbers(raw)
		local ok, item = pcall(function() return new("Item"):Item(raw) end)
		if not ok or not item.base then return end
		local a, w = item.armourData or {}, item.weaponData and item.weaponData[1] or {}
		local out = {}
		for _, k in ipairs(ARMOUR) do out[k] = a[k] or 0 end
		for _, k in ipairs(WEAPON) do out[k] = w[k] or 0 end
		return out
	end
	-- the one base whose numbers are the item's own: near them, and at least twice as near as the next
	local function byNumbers(list, said, text)
		local best, first, second
		for _, base in ipairs(list) do
			local have, off, count = numbers(text(base)), 0, 0
			for k, v in pairs(have and said or {}) do
				local most = math.max(math.abs(v), math.abs(have[k]))
				off, count = off + (most > 0 and math.min(math.max(math.abs(v - have[k]) - (k == "AttackRate" and 0.01 or k == "CritChance" and 0.01 or 1), 0) / most, 1) or 0), count + 1
			end
			if count > 0 then
				if not first or off < first then best, first, second = base, off, first elseif not second or off < second then second = off end
			end
		end
		if best and first <= 0.8 and (not second or second > 0.02 and first <= second / 2) then return best end
	end
	local function differ(a, b)
		for _, k in ipairs({ "Armour", "Evasion", "EnergyShield", "Ward", "BlockChance" }) do if (a.armour or {})[k] ~= (b.armour or {})[k] then return true end end
		for _, k in ipairs({ "PhysicalMin", "PhysicalMax", "FireMax", "ColdMax", "LightningMax", "ChaosMax", "AttackRateBase", "CritChanceBase" }) do if (a.weapon or {})[k] ~= (b.weapon or {})[k] then return true end end
	end
	local function strength(b)
		local w, n = b.weapon, 0
		if w then
			for _, t in ipairs({ "Physical", "Fire", "Cold", "Lightning", "Chaos" }) do n = n + (w[t .. "Min"] or 0) + (w[t .. "Max"] or 0) end
			return n * w.AttackRateBase * (1 + w.CritChanceBase / 100)
		end
		for _, k in ipairs(ARMOUR) do n = n + ((b.armour or {})[k] or 0) end
		return n
	end
	local function says(b)
		local t, w = {}, b.weapon
		if w then
			for _, k in ipairs({ "Physical", "Fire", "Cold", "Lightning", "Chaos" }) do if w[k .. "Max"] then t[#t + 1] = w[k .. "Min"] .. " to " .. w[k .. "Max"] .. " " .. k .. " Damage" end end
			t[#t + 1] = w.AttackRateBase .. " attacks per second"
			t[#t + 1] = w.CritChanceBase .. "% Critical Hit Chance"
		else
			for _, k in ipairs({ { "Armour", "Armour" }, { "Evasion", "Evasion Rating" }, { "EnergyShield", "Energy Shield" }, { "Ward", "Runic Ward" } }) do if (b.armour or {})[k[1]] then t[#t + 1] = b.armour[k[1]] .. " " .. k[2] end end
		end
		return table.concat(t, ", ")
	end
	-- a unique with several versions of which a guide names none: the ones it is counted in (Mageblood's first four Legacies in 40 builds)
	-- ("Counted as: Shield." of a belt, "Uncultivated" of a jewel: names of this calculator's, on no item. 28 Dec 2026)
	local WORD = { Uncultivated = "the one for Corrupted Magic Jewels", ["Cultivated (Rare Jewel Effect)"] = "the one for Corrupted Rare Jewels" }
	for _, k in ipairs({ "Helmet", "Body Armour", "Gloves", "Boots", "Shield" }) do WORD[k] = "what is socketed in it works as in " .. (k:match("s$") and "" or "a ") .. k end
	local function version(lines, at)
		local list, picked, alts = {}, {}, {}
		for _, l in ipairs(lines) do
			if l:match("^Variant: ") then list[#list + 1] = l:sub(10) end
			if l:match("^Possessed by ") or l:match("}Possessed by ") then return end      -- (a setting asks which Spirit)
			local n = l:match("^Selected Variant: (%d+)$") or l:match("^Selected Alt Variant[%a ]*: (%d+)$") or l:match("^Selected Variant Group: %d+=(%d+)$")
			if n then picked[#picked + 1] = tonumber(n) end
		end
		local kinds, names = 0, {}
		for _, v in ipairs(list) do if not v:match("^Pre ") and not v:match("^Current") then kinds = kinds + 1 end end
		for _, n in ipairs(picked) do if list[n] and not list[n]:match("^Current") then names[#names + 1] = WORD[list[n]] or (list[n]:gsub("/([^/]+)$", " and %1"):gsub("/", ", ")) end end
		if kinds > 1 and #names > 0 then return lines[at - 1] .. " comes in several versions, and nothing says which one this is. Counted as: " .. table.concat(names, table.concat(names):find(",", 1, true) and "; " or ", ") .. "." end
	end
	local busy
	function ourBase(raw)
		local guide = raw:match("\nOur Numbers: ([^\r\n]*)")
		if busy or not raw:match("Rarity:") then return raw end
		if guide then raw = raw:gsub("\nOur Numbers: [^\r\n]*", "", 1) end
		local lines, at, name = parts(raw)
		local list = name and data.itemBasesByName[name]
		local versions = guide and guide:match("version=any") and lines and at and at > 2 and version(lines, at) or nil
		if not list or not guide and (#list < 2 or raw:match("\nBase Type Id:") or raw:match("\nBase Variant:")) then return raw, versions end
		local whole = raw:match("\nImplicits: %d+") ~= nil                 -- the calculator's layout; else the game's, or a guide's list
		local copied = not guide and not whole and raw:match("\n%-%-%-%-+") ~= nil
		local said, id = {}, guide and guide:match("id=([^;]+)")
		for k, v in (guide or ""):gmatch("(%w+)=(%-?[%d%.]+)") do said[k] = tonumber(v) end
		if copied then
			for _, l in ipairs(lines) do
				l = l:gsub("(%d),(%d)", "%1%2")
				for k, p in pairs({ Armour = "^Armour: (%d+)", Evasion = "^Evasion Rating: (%d+)", EnergyShield = "^Energy Shield: (%d+)", Ward = "^Runic Ward: (%d+)", AttackRate = "^Attacks per Second: ([%d%.]+)", CritChance = "^Critical Hit Chance: ([%d%.]+)" }) do
					said[k] = tonumber(l:match(p)) or said[k]
				end
				local lo, hi = l:match("^Physical Damage: (%d+)%-(%d+)")
				if lo then said.PhysicalMin, said.PhysicalMax = tonumber(lo), tonumber(hi) end
			end
		end
		-- (one it does not name is one it does not have)
		if said.Armour or said.Evasion or said.EnergyShield or said.Ward then for _, k in ipairs(ARMOUR) do said[k] = said[k] or 0 end end
		local function text(base) return on(lines, at, name, base, not copied and not (whole and not guide)) end
		local function take(base) return text(base) end
		local own = id and data.itemBases[id]
		if own and own.type == list[1].type then return take(own), versions end
		if not copied then list = current(list) end
		local unique = raw:lower():match("rarity: unique")
		busy = true
		local ok, base, unsure = pcall(function()
			if guide and unique and (said.Ward or 0) > 0 and not name:match("^Rune") and crafts[name] then
				local all, seen = { unpack(list) }, {}
				for _, c in ipairs(crafts[name]) do
					local b = data.itemBases[c.baseTypeId]
					if b and not seen[b] then seen[b] = true; all[#all + 1] = b end
				end
				local found = byNumbers(all, said, text)
				if found then return found end
			end
			if #list == 1 then return (#data.itemBasesByName[name] > 1) and list[1] or nil end
			if next(said) then
				local found = byNumbers(list, said, text)
				if found then return found end
			end
			-- its implicit lines: a whole text without one does not have it; of a guide's list only what it names counts
			local best, score, tie, any
			for _, b in ipairs(list) do
				local n = 0
				for _, l in ipairs(b.implicitLines) do
					local has = false
					for i = at + 1, #lines do has = has or shape(lines[i]) == shape(l) and same(lines[i], l) end
					if has then n, any = n + 1, true elseif whole or copied then n = n - 1 end
				end
				if not score or n > score then best, score, tie = b, n, false elseif n == score then tie = true end
			end
			if not tie and (any or whole or copied) then return best end
			-- what a rare one's modifiers raise is what its base has
			local kinds, found = {}, nil
			for i = at + 1, #lines do
				local l = bare(lines[i])
				local k = l:match("^%d+%% increased ([%a ,]+)$")
				if k and not unique then for _, t in ipairs({ { "Armour", "Armour" }, { "Evasion", "Evasion" }, { "Energy Shield", "EnergyShield" } }) do if k:find(t[1], 1, true) then kinds[t[2]] = true end end end
			end
			if next(kinds) and list[1].armour then
				for _, b in ipairs(list) do
					local fits = true
					for _, k in ipairs({ "Armour", "Evasion", "EnergyShield" }) do fits = fits and ((b.armour[k] ~= nil) == (kinds[k] == true)) end
					if fits then if found then found = false break end found = b end
				end
				if found then return found end
			end
			-- nothing tells: never the stronger one, and the player is told
			local low, other, lines2 = list[1], false, {}
			for _, b in ipairs(list) do
				if strength(b) < strength(low) then low = b end
				if differ(b, list[1]) then other = true end
				for _, l in ipairs(b.implicitLines) do if not l:match("^Grants Skill") then lines2[l] = (lines2[l] or 0) + 1 end end
			end
			local some = {}
			for _, b in ipairs(list) do for _, l in ipairs(b.implicitLines) do if lines2[l] and lines2[l] < #list then some[#some + 1] = '"' .. l .. '"'; lines2[l] = nil end end end
			local why
			if other then why = "The game has " .. #list .. " bases called " .. name .. ", and nothing says which one this is. Counted as the weakest of them: " .. says(low) .. "."
			elseif #some > 0 then why = "The game has " .. #list .. " bases called " .. name .. ", each with a line of its own, and nothing says which one this is. None of these is counted: " .. table.concat(some, ", ") .. "." end
			return why and other and low or nil, why
		end)
		busy = nil
		if not ok then return raw end
		return base and take(base) or raw, unsure or versions
	end
	-- A ring's or an amulet's catalyst (28 Dec 2026): eng_engine.py and engine_host.js write "Our Quality: Cold;20;game" for what a guide says of it.
	-- Whether the values beside it have it in them already, the values tell, against the rolls the game has for that kind of item:
	--   one above the highest roll there is: they have it; one inside the rolls that no roll times the quality gives: they do not; all of them the
	--   very top of a tier, on an item whose other lines are too (one at most is not: a planned item): they do not; all of them the top of a tier
	--   times the quality: they do. An item written the way the game writes one ("game") has it unless it is a planned one whose values say no;
	--   one from a build code ("calculator") can be either, and where nothing tells the values stay as they are.
	-- What does not have it gets the calculator's own lines for it (Catalyst, CatalystQuality, {tags:}). A line with its range and not its roll
	-- never has it: the base's own that we add, and the text of a unique the guide only names; nor has one with its tags (a line typed in by hand
	-- in the calculator). A desecrated line tells nothing: one guide has it without beside others that have it.
	local KINDS = { Life = "Flesh", Mana = "Neural", Defence = "Carapace", Physical = "Uul-Netol's", Fire = "Xoph's", Cold = "Tul's", Lightning = "Esh's", Chaos = "Chayula's",
		Attack = "Reaver", Caster = "Sibilant", Speed = "Skittering", Attribute = "Adaptive", Minion = "Necrotic" }
	local rolls
	local function numbersOf(line)
		local out = {}
		for a, b in bare(line):gsub("(%d)%-(%d)", "%1~%2"):gmatch("(%d+%.?%d*)~?(%d*%.?%d*)") do out[#out + 1] = { tonumber(a), tonumber(b) or tonumber(a) } end
		return out
	end
	local function allRolls()
		if rolls then return rolls end
		rolls = {}
		local essence = {}
		for _, e in pairs(data.essences or {}) do
			for _, k in ipairs({ "Ring", "Amulet" }) do
				local id = e.mods and e.mods[k]
				if type(id) == "string" then essence[id] = essence[id] or {}; essence[id][k:lower()] = true end
			end
		end
		for old, list in ipairs({ data.itemMods.Item, data.itemMods.Desecrated }) do
			for id, m in pairs(list) do
				local on = essence[id] or {}
				for i, k in ipairs(m.weightKey or {}) do if (m.weightVal[i] or 0) > 0 then on[k] = true end end
				for _, l in ipairs(m) do
					for one in tostring(l):gmatch("[^\n]+") do
						local s = shape(one)
						rolls[s] = rolls[s] or {}
						table.insert(rolls[s], { tags = m.modTags or {}, on = on, old = old == 2, n = numbersOf(one) })
					end
				end
			end
		end
		return rolls
	end
	function ourCatalyst(raw)
		local kind, q, from = raw:match("\nOur Quality: (%a+);(%d+);(%a+)")
		if not kind then return raw end
		raw = raw:gsub("\nOur Quality: [^\r\n]*", "", 1)
		q = tonumber(q)
		local lines, at, name = parts(raw)
		local base = lines and name and data.itemBasesByName[name] and data.itemBasesByName[name][1]
		if not base or not KINDS[kind] or q == 0 or base.type ~= "Ring" and base.type ~= "Amulet" then return raw end
		local mine = {}
		for _, t in ipairs(kind == "Defence" and { "defences", "armour", "evasion", "energy_shield" } or { kind:lower() }) do mine[t] = true end
		local function has(tags) for _, t in ipairs(tags) do if mine[t] then return true end end return false end
		local function write(raise)
			for i, tags in pairs(raise) do if not lines[i]:match("{tags:") then lines[i] = "{tags:" .. table.concat(tags, ",") .. "}" .. lines[i] end end
			table.insert(lines, at + 1, "CatalystQuality: " .. q)
			table.insert(lines, at + 1, "Catalyst: " .. KINDS[kind])
			return table.concat(lines, "\n")
		end
		if raw:match("{tags:") and raw:match("Rarity: UNIQUE") then return write({}) end
		local ranged, plain, magnitude = {}, {}, raw:lower():match("explicit ([%a ]-)modifier magnitudes")
		local known, notTop = 0, 0
		local function any(line, fits, test)
			local have = numbersOf(line)
			for _, n in ipairs(fits) do
				local all = true
				for k, v in ipairs(have) do all = all and n[k] ~= nil and test(v[1], n[k][1], n[k][2]) end
				if all then return true end
			end
			return false
		end
		local function isTop(v, _, hi) return v == hi end
		for i = at + 1, #lines do
			local s, tags, fits, own, old = shape(lines[i]), nil, {}, {}, false
			for k, own in ipairs(base.implicitLines or {}) do if shape(own) == s and has((base.implicitModTypes or {})[k] or {}) and lines[i]:match("%(%d") then tags = base.implicitModTypes[k] end end
			for _, m in ipairs(allRolls()[s] or {}) do
				if m.on[base.type:lower()] or m.on.default then
					own[#own + 1] = m.n
					if has(m.tags) then tags = tags or m.tags; fits[#fits + 1] = m.n; old = old or m.old end
				end
			end
			local range = lines[i]:match("%(%-?%d[%d%.]*%-%-?%d")
			if #own > 0 and not range then known = known + 1; if not any(lines[i], own, isTop) then notTop = notTop + 1 end end
			if lines[i]:match("{tags:") then ranged[i] = {} elseif tags and range then ranged[i] = tags
			elseif tags and #fits > 0 then
				local off = old        -- (what the item itself raises besides cannot be told apart)
				for w in (magnitude or ""):gmatch("%a+") do for _, t in ipairs(tags) do off = off or t == w end end
				plain[#plain + 1] = { i = i, tags = tags, fits = fits, off = off }
			end
		end
		local up = 1 + q / 100
		local over, never, top, topUp = false, false, true, true
		local seen = 0
		for _, l in ipairs(plain) do
			if not l.off then
				seen = seen + 1
				local inside = any(lines[l.i], l.fits, function(v, lo, hi) return v >= lo and v <= hi end)
				local after = any(lines[l.i], l.fits, function(v, lo, hi)
					if v % 1 ~= 0 or lo % 1 ~= 0 or hi % 1 ~= 0 then return v >= math.floor(lo * up) and v <= hi * up end
					for r = lo, hi do if math.floor(r * up + 1e-6) == v then return true end end
					return false
				end)
				if after and not inside then over = true elseif inside and not after then never = true end
				top = top and any(lines[l.i], l.fits, isTop)
				topUp = topUp and any(lines[l.i], l.fits, function(v, _, hi) return v == math.floor(hi * up + 1e-6) end)
			end
		end
		local planned = known > 3 and notTop < 2
		local before = seen > 0 and not over and (never and (planned or from == "pob") or not never and planned and top and not topUp)
		if before then for _, l in ipairs(plain) do ranged[l.i] = l.tags end end
		ourCatalystSays = before and "before" or (over and not never or topUp and not top and seen > 1 or from == "game") and "after" or seen > 0 and "open" or "nothing"
		local open
		if #plain > 0 and (ourCatalystSays == "open" or ourCatalystSays == "nothing") then
			open = "Your " .. name .. " has " .. q .. "% Quality for its " .. kind .. " modifiers, and nothing says whether the values listed for it have that in them already. They are counted as listed, so it may be a little stronger than this."
		end
		return next(ranged) and write(ranged) or raw, open
	end
	-- a character's item: the game's answer has its numbers, and the import kept the armour's only
	function ourImportedBase(item, given)
		local list = data.itemBasesByName[item.baseName or ""]
		if not list or #list < 2 then return end
		local said = {}
		for _, p in ipairs(given.properties or {}) do
			local name = tostring(p.name):gsub("%[([^|%]]*)|?([^%]]*)%]", function(a, b) return b ~= "" and b or a end)
			local v = p.values and p.values[1] and tostring(p.values[1][1]):gsub("(%d),(%d)", "%1%2") or ""
			local key = ({ Armour = "Armour", ["Evasion Rating"] = "Evasion", ["Energy Shield"] = "EnergyShield", ["Runic Ward"] = "Ward", ["Attacks per Second"] = "AttackRate", ["Critical Hit Chance"] = "CritChance" })[name]
			if key then said[key] = tonumber(v:match("[%d%.]+")) end
			if name == "Physical Damage" then said.PhysicalMin, said.PhysicalMax = tonumber(v:match("^(%d+)")), tonumber(v:match("%-(%d+)")) end
		end
		if not next(said) then return end
		if said.Armour or said.Evasion or said.EnergyShield or said.Ward then for _, k in ipairs(ARMOUR) do said[k] = said[k] or 0 end end
		item.base = list[1]
		local lines, at, name = parts(item:BuildRaw())
		item.base = nil
		if not lines then return end
		busy = true
		local ok, base = pcall(byNumbers, list, said, function(b) return on(lines, at, name, b) end)
		busy = nil
		return ok and base or nil
	end
end
