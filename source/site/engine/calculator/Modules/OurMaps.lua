-- The lines of maps (27 Dec 2026): Waystones, Tablets, Logbooks, Strongboxes, and the Trial of the Sekhemas' relics, boons and afflictions.
-- Typed or pasted under "Extra lines" on the calculator page. What changes the fight counts; every other line has a reason (nothing).
-- Loaded twice, like items2.lua. The engine's part is in tools/eng_hooks_maps.py.
local part, L = ...

if part == "rules" then
	local mod, flag, ours = L.mod, L.flag, L.ours
	local TYPES = { "Physical", "Fire", "Cold", "Lightning", "Chaos" }
	local function cap(s) return (s:gsub("^%l", string.upper)) end
	local function when(var) return { type = "Condition", var = var } end
	local function whenNot(var) return { type = "Condition", var = var, neg = true } end
	local function of(var, limit) return { type = "Multiplier", var = var, limit = limit } end
	local function foe(m, ...) return mod("EnemyModifier", "LIST", { mod = m }, ...) end
	local function minions(m) return mod("MinionModifier", "LIST", { mod = m }) end
	-- the setting a line waits for: it is shown, and the page names it beside the line (headless.lua ourExtraLines)
	local function asks(var) return flag("OurBrings:" .. var) end
	local function nothing(why, list)
		for _, p in ipairs(list) do ourNoNumber[p] = why; ours(p, { flag("OurNoNumber") }) end
	end
	-- one rule for "increased" and "reduced" ({inc}), "more" and "less" ({more}): f gets the number with its sign
	local function both(p, f)
		for word, other in pairs({ inc = { increased = 1, reduced = -1 }, more = { more = 1, less = -1 } }) do
			if p:find("{" .. word .. "}", 1, true) then
				for w, sign in pairs(other) do ours((p:gsub("{" .. word .. "}", w)), function(num, ...) return f(num * sign, ...) end) end
				return
			end
		end
	end

	---------------------------------------------------------------- which monster a line is about
	-- "Monsters" is each of them; the others count when the enemy under Settings is that one
	local UNIQUE = { { when("Unique") }, "enemyIsBoss" }
	local RARE = { { when("RareOrUnique"), whenNot("Unique") }, "conditionEnemyRareOrUnique" }
	local function kind(name) return { { when("OurFoe" .. name) }, "ourFoeKind" } end
	local WHO = { ["monsters"] = { { } }, ["unique boss"] = UNIQUE, ["map bosses"] = UNIQUE, ["bosses"] = UNIQUE, ["unique monsters"] = UNIQUE, ["rare monsters"] = RARE,
		["zarokh, the temporal"] = kind("Zarokh"), ["strongbox monsters"] = kind("Strongbox"), ["runic monsters"] = kind("Runic"), ["abyssal monsters"] = kind("Abyssal"), ["breach monsters"] = kind("Breach"),
		["humanoid monsters"] = kind("Humanoid"), ["construct monsters"] = kind("Construct"), ["rogue exiles"] = kind("Exile"), ["rogue exiles in your maps"] = kind("Exile"), ["harvest monsters in your maps"] = kind("Harvest"), ["legion monsters in your maps"] = kind("Legion"), ["metamorphs in your maps"] = kind("Metamorph") }
	-- the same line for each of them; make: what the number does, as a list of mods of the enemy
	local function each(line, make)
		for who, w in pairs(WHO) do
			both((line:gsub("{who}", (who:gsub("%-", "%%-")))), function(num, ...)
				local out = w[2] and { asks(w[2]) } or { }
				for _, m in ipairs(make(num, ...)) do
					for _, t in ipairs(w[1]) do m[#m + 1] = t end
					out[#out + 1] = foe(m)
				end
				return out
			end)
		end
	end
	local function change(name, kindOf) return function(num) return { mod(name, kindOf, num) } end end

	---------------------------------------------------------------- what monsters do to you
	each("^{who} deals? (%d+)%% {inc} damage$", change("Damage", "INC"))
	each("^{who} deals? (%d+)%% {more} damage$", change("Damage", "MORE"))
	both("^(%d+)%% {inc} monster damage$", function(num) return { foe(mod("Damage", "INC", num)) } end)
	both("^(%d+)%% {more} monster damage$", function(num) return { foe(mod("Damage", "MORE", num)) } end)
	-- (the calculator's enemy hits half the time with Attacks and half with Spells, unless "Enemy Damage Type" says which)
	for _, s in ipairs({ { "attack", "OurAttackSpeed" }, { "cast", "OurCastSpeed" } }) do
		both("^(%d+)%% {inc} monster " .. s[1] .. " speed$", function(num) return { foe(mod(s[2], "INC", num)) } end)
		both("^monsters have (%d+)%% {inc} " .. s[1] .. " speed$", function(num) return { foe(mod(s[2], "INC", num)) } end)
		both("^monsters have (%d+)%% {inc} " .. s[1] .. " speed while on low life$", function(num) return { asks("conditionEnemyLowLife"), foe(mod(s[2], "INC", num, when("LowLife"))) } end)
	end
	each("^{who} have (%d+)%% {inc} attack, cast and movement speed$", change("Speed", "INC"))
	each("^{who} has (%d+)%% {inc} attack and cast speed$", change("Speed", "INC"))
	ours("^monsters have onslaught$", { foe(mod("Speed", "INC", 20)) })      -- (keyword help)
	both("^monsters have (%d+)%% {inc} action speed$", function(num) return { foe(mod("ActionSpeed", "INC", num)) } end)
	for _, t in ipairs(TYPES) do
		local low = t:lower()
		for _, p in ipairs({ "^monsters deal (%-?%d+)%% of damage as extra " .. low .. "$", "^monsters gain (%-?%d+)%% of damage as extra " .. low .. " damage$" }) do
			ours(p, function(num) return { foe(mod("DamageGainAs" .. t, "BASE", num)) } end)
		end
		ours("^monsters deal (%-?%d+)%% of physical damage as extra " .. low .. "$", function(num) return { foe(mod("PhysicalDamageGainAs" .. t, "BASE", num)) } end)
		ours("^(%d+)%% of monster physical damage is converted to " .. low .. "$", function(num) return { foe(mod("PhysicalDamageConvertTo" .. t, "BASE", num)) } end)
		for _, p in ipairs({ "^monster damage penetrates (%d+)%% of " .. low .. " resistance$", "^monsters penetrate (%d+)%% " .. low .. " resistance$" }) do
			ours(p, function(num) return { foe(mod("OurPen" .. t, "BASE", num)) } end)
		end
		ours("^monsters are immune to " .. low .. " damage$", { foe(mod(t .. "DamageTaken", "MORE", -100)) })
		both("^players and monsters take (%d+)%% {inc} " .. low .. " damage$", function(num) return { mod(t .. "DamageTaken", "INC", num), foe(mod(t .. "DamageTaken", "INC", num)) } end)
	end
	ours("^monster damage penetrates (%d+)%% elemental resistances$", function(num) return { foe(mod("OurPenElemental", "BASE", num)) } end)
	ours("^monsters overwhelm (%d+)%% physical damage reduction$", function(num) return { foe(mod("PhysicalOverwhelm", "BASE", num)) } end)
	both("^monsters have (%d+)%% {inc} critical hit chance$", function(num) return { foe(mod("CritChance", "INC", num)) } end)
	both("^monsters have (%d+)%% {inc} critical hit chance against enemies on full life$", function(num) return { asks("conditionFullLife"), foe(mod("CritChance", "INC", num, { type = "ActorCondition", actor = "enemy", var = "FullLife" })) } end)
	ours("^monsters have %+?(%d+)%% critical damage bonus$", function(num) return { foe(mod("CritMultiplier", "BASE", num)) } end)
	ours("^monsters' hits are always critical hits$", { foe(flag("AlwaysCrit")) })
	both("^monsters have (%d+)%% {inc} accuracy rating$", function(num) return { foe(mod("Accuracy", "INC", num)) } end)
	ours("^monsters' hits can't be evaded$", { foe(flag("CannotBeEvaded")) })
	both("^monsters have (%d+)%% {inc} stun buildup$", function(num) return { foe(mod("OurStunBuildup", "INC", num)) } end)

	-- Ailments on you. Ailment Application (keyword help): Bleeding, Poison and Shock chance, Flammability Magnitude, Freeze Buildup
	for _, p in ipairs({ "^monsters? have (%d+)%% {inc} elemental ailment application$" }) do both(p, function(num) return { foe(mod("OurApplyElemental", "INC", num)) } end) end
	for line, name in pairs({ ["monsters have (%d+)%% {inc} flammability magnitude"] = "OurApplyIgnite", ["monsters inflict (%d+)%% {inc} flammability magnitude"] = "OurApplyIgnite", ["monsters have (%d+)%% {inc} freeze buildup"] = "OurApplyFreeze",
		["monsters have (%d+)%% {inc} chance to shock"] = "OurApplyShock", ["monsters have (%d+)%% {inc} shock chance"] = "OurApplyShock" }) do
		both("^" .. line .. "$", function(num) return { foe(mod(name, "INC", num)) } end)
	end
	ours("^monsters have a (%d+)%% chance to cause elemental ailments on hit$", function(num) return { foe(mod("ElementalAilmentChance", "BASE", num)) } end)
	ours("^all monster damage from hits always ignites$", { foe(mod("IgniteChance", "BASE", 100)), foe(flag("AllDamageIgnites")) })
	ours("^all damage from monsters' hits contributes to poison magnitude$", { foe(flag("OurAllPoisons")) })
	ours("^all damage from monsters' hits contributes to chill magnitude$", { foe(flag("OurAllChills")) })
	ours("^all damage from monsters' hits contributes to shock chance$", { foe(flag("OurAllShocks")) })
	ours("^monsters have (%d+)%% chance to poison on hit$", function(num) return { foe(mod("PoisonChance", "BASE", num)) } end)
	ours("^monsters poison on hit$", { foe(mod("PoisonChance", "BASE", 100)) })
	ours("^monsters have (%d+)%% chance to inflict bleeding on hit$", function(num) return { foe(mod("OurBleedChance", "BASE", num)) } end)
	ours("^monsters' attack hits inflict bleeding$", { foe(mod("OurBleedChance", "BASE", 100)) })
	ours("^monsters inflict withered for %d+ seconds on hit$", { flag("Condition:CanBeWithered"), asks("multiplierWitheredStackCountSelf") })
	ours("^monsters blind on hit$", { asks("conditionBlinded") })
	for _, p in ipairs({ "^monsters maim on hit with attacks$", "^monsters have %d+%% chance to maim on hit with attacks$" }) do ours(p, { asks("conditionOurMaimed") }) end      -- (15% reduced Evasion Rating: CalcSetup)
	-- Armour Break: each Hit takes its share of the Physical Damage it deals off your Armour
	for _, p in ipairs({ "^monsters break armour equal to (%d+)%% of physical damage dealt$", "^monsters' hits break armour equal to (%d+)%% of physical damage dealt$" }) do
		ours(p, function(num) return { asks("multiplierOurArmourBreaks"), foe(mod("OurBreaksArmour", "BASE", num)) } end)
	end
	for _, p in ipairs({ "^monsters are enraged$", "^strongbox monsters are enraged$" }) do      -- (keyword help: 25% Toughness, 25% increased damage)
		local t = p:find("strongbox") and when("OurFoeStrongbox") or nil
		local mods = { foe(mod("OurToughness", "BASE", 25, t)), foe(mod("Damage", "INC", 25, t)) }
		if t then mods[3] = asks("ourFoeKind") end
		ours(p, mods)
	end
	-- Monster Soul Eater (keyword help): each Soul 1% increased Skill Speed and 2% less damage taken, 50 at most
	ours("^natural rare monsters in area eat the souls of slain monsters in their presence$", { asks("multiplierOurMonsterSouls"), asks("conditionEnemyRareOrUnique"),
		foe(mod("Speed", "INC", 1, { type = "Multiplier", var = "OurMonsterSouls", limit = 50, actor = "enemy" }, when("RareOrUnique"), whenNot("Unique"))),
		foe(mod("DamageTaken", "MORE", -2, { type = "Multiplier", var = "OurMonsterSouls", limit = 50, actor = "enemy" }, when("RareOrUnique"), whenNot("Unique"))) })
	-- each step of Delirium, as the calculator has it for 20% to 100%: 0.8% less Damage taken and 0.3% increased Damage for each 1%
	ours("^players in area are (%d+)%% delirious$", function(num) return { foe(mod("DamageTaken", "MORE", -0.8 * math.min(num, 100))), foe(mod("Damage", "INC", 0.3 * math.min(num, 100))) } end)

	---------------------------------------------------------------- what monsters have
	-- Effectiveness (keyword help): 1% more Toughness for each 1%
	each("^{who} have (%d+)%% {inc} effectiveness$", change("OurEffectiveness", "INC"))
	each("^{who} have (%d+)%% {more} effectiveness$", change("OurEffectiveness", "MORE"))
	for p, w in pairs({ ["^(%d+)%% {inc} effectiveness of strongbox monsters$"] = { when("OurFoeStrongbox") }, ["^(%d+)%% {inc} effectiveness of rare breach monsters in map$"] = { when("OurFoeBreach"), RARE[1][1], RARE[1][2] } }) do
		both(p, function(num) return { asks("ourFoeKind"), foe(mod("OurEffectiveness", "INC", num, w[1], w[2], w[3])), w[2] and asks("conditionEnemyRareOrUnique") or nil } end)
	end
	ours("^abyssal monsters have (%d+)%% increased effectiveness for each closed pit, up to (%d+)%%$", function(num, _, most)
		return { asks("ourFoeKind"), asks("multiplierOurClosedPits"), foe(mod("OurEffectiveness", "INC", num, { type = "Multiplier", var = "OurClosedPits", limit = most / num, actor = "enemy", ourExact = true }, when("OurFoeAbyssal"))) }
	end)
	each("^{who} take (%d+)%% {inc} damage$", change("DamageTaken", "INC"))
	each("^{who} takes? (%d+)%% {more} damage$", change("DamageTaken", "MORE"))
	-- how much Life they have changes how long a kill takes, and what a corpse's explosion is worth
	both("^(%d+)%% {more} monster life$", function(num) return { foe(mod("Life", "MORE", num)) } end)
	for _, p in ipairs({ "^{who} ha[sv]e? (%d+)%% {inc} life$", "^{who} have (%d+)%% {inc} maximum life$" }) do each(p, change("Life", "INC")) end
	for _, p in ipairs({ "^{who} have (%d+)%% {more} life$", "^{who} have (%d+)%% {more} maximum life$" }) do each(p, change("Life", "MORE")) end
	ours("^monsters gain (%d+)%% of maximum life as extra maximum energy shield$", function(num) return { foe(mod("LifeGainAsEnergyShield", "BASE", num)) } end)
	ours("^monsters spawn with an additional (%d+)%% of life missing$", function(num) return { foe(mod("OurLifeMissing", "BASE", num)) } end)
	ours("^expedition monsters in your maps spawn with half of their life missing$", { asks("ourFoeKind"), foe(mod("OurLifeMissing", "BASE", 50, when("OurFoeRunic"))) })
	for _, t in ipairs({ "fire", "cold", "lightning", "chaos" }) do ours("^([%+%-]%d+)%% monster " .. t .. " resistance$", function(num) return { foe(mod(cap(t) .. "Resist", "BASE", num)) } end) end
	ours("^([%+%-]%d+)%% monster elemental resistances$", function(num) return { foe(mod("ElementalResist", "BASE", num)) } end)
	ours("^([%+%-]%d+)%% monster physical damage reduction$", function(num) return { foe(mod("PhysicalDamageReduction", "BASE", num)) } end)
	ours("^monsters have ([%+%-]%d+)%% to all resistances$", function(num) return { foe(mod("ElementalResist", "BASE", num)), foe(mod("ChaosResist", "BASE", num)) } end)
	ours("^monsters have ([%+%-]%d+)%% to all maximum resistances$", function(num) return { foe(mod("OurMaxResist", "BASE", num)) } end)
	-- 35% to 55% of what a monster of the level has; which of them it is stays hidden on the card, so the middle
	ours("^monsters are armoured$", { foe(mod("Armour", "INC", 45)) })
	ours("^monsters are evasive$", { foe(mod("Evasion", "INC", 45)) })
	both("^monsters have (%d+)%% {inc} armour, evasion and energy shield$", function(num) return { foe(mod("Armour", "INC", num)), foe(mod("Evasion", "INC", num)) } end)
	both("^monsters have (%d+)%% {inc} ailment threshold$", function(num) return { foe(mod("EnemyAilmentThreshold", "INC", num)) } end)
	both("^monsters have (%d+)%% {inc} elemental ailment threshold$", function(num) return { foe(mod("EnemyAilmentThreshold", "INC", num)) } end)
	both("^monsters have (%d+)%% {inc} stun threshold$", function(num) return { foe(mod("EnemyStunThreshold", "INC", num)) } end)
	ours("^monsters cannot be stunned$", { foe(mod("StunBuildup", "MORE", -100)) })
	both("^(%d+)%% {more} effect of curses on monsters$", function(num) return { foe(mod("CurseEffectOnSelf", "MORE", num)) } end)
	both("^(%d+)%% {inc} effect of curses on monsters$", function(num) return { foe(mod("CurseEffectOnSelf", "INC", num)) } end)
	ours("^monsters are hexproof$", { foe(flag("Hexproof")) })
	both("^monsters take (%d+)%% {inc} extra damage from critical hits$", function(num) return { foe(mod("SelfCritMultiplier", "INC", num)) } end)
	ours("^hits against monsters cannot be critical hits$", { flag("NeverCrit"), minions(flag("NeverCrit")) })
	local function avoid(num, elemental, rest)
		local out = { }
		if elemental then for _, n in ipairs({ "SelfIgniteChance", "SelfShockChance", "FreezeBuildup", "ElectrocuteBuildup" }) do out[#out + 1] = foe(mod(n, "MORE", -num)) end end
		if rest then for _, n in ipairs({ "PoisonChance", "BleedChance" }) do out[#out + 1] = mod(n, "MORE", -num); out[#out + 1] = minions(mod(n, "MORE", -num)) end end
		return out
	end
	ours("^monsters have (%d+)%% chance to avoid elemental ailments$", function(num) return avoid(num, true) end)
	ours("^monsters have (%d+)%% chance to avoid ailments$", function(num) return avoid(num, true, true) end)
	ours("^monsters have a (%d+)%% chance to avoid poison, impale, and bleeding$", function(num) return avoid(num, nil, true) end)
	ours("^monsters have (%d+)%% chance to avoid all damage from hits$", function(num) return { mod("DPS", "MORE", -num), minions(mod("DPS", "MORE", -num)) } end)
	ours("^cannot leech from monsters$", { foe(flag("CannotLeechLifeFromSelf")), foe(flag("CannotLeechManaFromSelf")), foe(flag("CannotLeechEnergyShieldFromSelf")) })
	ours("^life cannot be leeched from monsters$", { foe(flag("CannotLeechLifeFromSelf")) })
	ours("^mana cannot be leeched from monsters$", { foe(flag("CannotLeechManaFromSelf")) })
	for _, p in ipairs({ "^monsters' action speed cannot be modified to below base value$", "^monsters' action speed cannot be slowed below base$" }) do ours(p, { foe(mod("MinimumActionSpeed", "MAX", 100)) }) end
	ours("^monsters reflect (%d+)%% of physical damage$", function(num) return { mod("OurReflectPhysical", "BASE", num) } end)
	ours("^monsters reflect (%d+)%% of elemental damage$", function(num) return { mod("OurReflectElemental", "BASE", num) } end)
	ours("^players and their minions cannot take reflected damage$", { flag("OurNoReflect") })

	---------------------------------------------------------------- what you lose
	local function maxRes(num) local out = { } for _, t in ipairs({ "Fire", "Cold", "Lightning", "Chaos" }) do out[#out + 1] = mod(t .. "ResistMax", "BASE", num) end return out end
	ours("^([%+%-]?%d+)%% maximum player resistances$", maxRes)
	ours("^players have ([%+%-]%d+)%% to all resistances$", function(num) return { mod("ElementalResist", "BASE", num), mod("ChaosResist", "BASE", num) } end)
	local function several(kindOf, ...) local names = { ... } return function(num) local out = { } for _, n in ipairs(names) do out[#out + 1] = mod(n, kindOf, num) end return out end end
	both("^players have (%d+)%% {more} recovery rate of life and energy shield$", several("MORE", "LifeRecoveryRate", "EnergyShieldRecoveryRate"))
	both("^players have (%d+)%% {more} recovery rate of life, mana and energy shield$", several("MORE", "LifeRecoveryRate", "ManaRecoveryRate", "EnergyShieldRecoveryRate"))
	both("^players have (%d+)%% {more} armour, evasion and energy shield$", several("MORE", "Armour", "Evasion", "EnergyShield"))
	both("^players have (%d+)%% {more} maximum life and energy shield$", several("MORE", "Life", "EnergyShield"))
	both("^players have (%d+)%% {more} armour$", several("MORE", "Armour"))
	both("^players have (%d+)%% {more} accuracy rating$", several("MORE", "Accuracy"))
	both("^players have (%d+)%% {more} area of effect$", several("MORE", "AreaOfEffect"))
	both("^players have (%d+)%% {more} cooldown recovery rate$", several("MORE", "CooldownRecovery"))
	both("^players have (%d+)%% {inc} chance to block$", several("INC", "BlockChance"))
	both("^players gain (%d+)%% {inc} flask charges$", several("INC", "FlaskChargesGained"))
	both("^players have (%d+)%% {inc} effect of non%-curse auras from skills$", function(num) return { mod("AuraEffect", "INC", num, { type = "SkillType", skillType = SkillType.Aura }, { type = "SkillType", skillType = SkillType.AppliesCurse, neg = true }) } end)
	both("^players deal (%d+)%% {more} projectile damage$", function(num) return { mod("Damage", "MORE", num, nil, ModFlag.Projectile) } end)
	ours("^players cannot regenerate life, mana or energy shield$", { flag("NoLifeRegen"), flag("NoManaRegen"), flag("NoEnergyShieldRegen") })
	ours("^players have no life or mana regeneration$", { flag("NoLifeRegen"), flag("NoManaRegen") })
	ours("^players cannot inflict exposure$", { flag("OurNoExposure") })
	ours("^players have blood magic$", { mod("Keystone", "LIST", "Blood Magic") })
	ours("^player's life and mana recovery from flasks are instant$", { mod("FlaskInstantRecovery", "BASE", 100) })
	ours("^players take (%d+) chaos damage per second$", function(num) return { mod("ChaosDegen", "BASE", num) } end)
	-- "3 out of every 10 seconds": on average over a fight
	ours("^players and their minions deal no damage for (%d+) out of every (%d+) seconds$", function(num, _, every) return { mod("DPS", "MORE", -100 * num / every), minions(mod("DPS", "MORE", -100 * num / every)) } end)
	both("^players have (%d+)%% {more} movement and skill speed for each time they've used a skill recently$", function(num) return { asks("multiplierSkillUsedRecently"), mod("Speed", "MORE", num, of("SkillUsedRecently")), mod("WarcrySpeed", "MORE", num, of("SkillUsedRecently")) } end)
	-- Marked for Death (keyword help): 50% increased damage taken
	for _, p in ipairs({ "^players are marked for death for %d+ seconds$", "^players are marked for death for %d+ seconds after killing a rare or unique monster$" }) do ours(p, { asks("conditionOurMarkedForDeath"), mod("DamageTaken", "INC", 50, when("OurMarkedForDeath")) }) end
	-- Soul Eater (keyword help): each Soul 1% increased Skill Speed, 50 at most
	ours("^players steal the eaten souls of slain rare monsters in area$", { asks("multiplierOurSouls"), mod("Speed", "INC", 1, of("OurSouls", 50)), mod("WarcrySpeed", "INC", 1, of("OurSouls", 50)) })

	-- Curses on you. A line that holds you Cursed: the Curse's own strength at the level the map's modifier gives (level 1, Vulnerability 10).
	-- Curse zones have Curses of their own, 30 for each. CalcPerform puts the strongest of each on you, with your own effect of Curses on you.
	local CURSES = { ["enfeeble"] = { "Enfeeble", 20, 30, 20 }, ["temporal chains"] = { "TemporalChains", 40, 30, 26 }, ["elemental weakness"] = { "ElementalWeakness", 40, 30, 30 }, ["vulnerability"] = { "Vulnerability", 1136, nil, 191 }, ["despair"] = { "Despair", 35, nil, 30 } }
	local anyCurse = { asks("ourMapCurse") }
	for name, c in pairs(CURSES) do
		for _, p in ipairs({ "^players are cursed with ", "^you are cursed with " }) do if p:find("players") then ours(p .. name .. "$", { mod("OurCurseOnYou", "LIST", { name = c[1], value = c[2] }) }) end end
		if c[3] then ours("^players are periodically cursed with " .. name .. "$", { asks("conditionOurMapCursed"), mod("OurCurseOnYou", "LIST", { name = c[1], value = c[3] }, when("OurMapCursed")) }) end
		-- (one picked at random: its strength from the Curse's keyword help)
		anyCurse[#anyCurse + 1] = mod("OurCurseOnYou", "LIST", { name = c[1], value = c[4] }, when("OurCurse" .. c[1]))
	end
	for _, p in ipairs({ "^runic monsters apply a random curse on hit$", "^monsters inflict a random hex on hit$", "^monsters have %d+%% chance to inflict a random hex on hit$", "^monsters' melee attacks apply random hexes on hit$", "^casts a random hex curse spell when activated$", "^cursed by winter hags$" }) do
		ours(p, anyCurse)
	end

	-- Ground you may stand on: only when Settings say you do
	-- Ignited Ground Ignites you for a share of the damage the map gives it: 200, 400, 600 or 600 Fire a second by the Waystone's tier (the page adds "(Tier 12)")
	local GROUND = { 200, 400, 600, 600 }
	local function burning(tier) return { asks("conditionOnIgnitedGround"), mod("FireDegen", "BASE", GROUND[tier < 6 and 1 or tier < 11 and 2 or 3], when("OnIgnitedGround")) } end
	ours("^area has patches of ignited ground$", burning(16))
	ours("^area has patches of ignited ground %(tier (%d+)%)$", burning)
	ours("^area has patches of chilled ground$", { asks("conditionOnChilledGround"), mod("ChillVal", "OVERRIDE", 30, when("OnChilledGround")) })
	ours("^area has patches of shocked ground$", { asks("conditionOnShockedGround"), mod("DamageTaken", "INC", 20, when("OnShockedGround")) })
	ours("^area has patches of shocked ground which increase damage taken by (%d+)%%$", function(num) return { asks("conditionOnShockedGround"), mod("DamageTaken", "INC", num, when("OnShockedGround")) } end)
	ours("^area has patches of mana siphoning ground$", { asks("conditionOurOnSiphonGround"), mod("ManaDegen", "BASE", 20, when("OurOnSiphonGround")), mod("LightningDegen", "BASE", 120, when("OurOnSiphonGround")) })

	---------------------------------------------------------------- the Trial of the Sekhemas
	both("^(%d+)%% {inc} maximum honour$", several("INC", "OurHonour"))
	ours("^([%+%-]?%d+)%% to honour resistance$", function(num) return { mod("OurHonourResist", "BASE", num) } end)
	ours("^([%+%-]?%d+)%% to maximum honour resistance$", function(num) return { mod("OurHonourResistMax", "BASE", num) } end)
	ours("^maximum honour is (%d+)$", function(num) return { mod("OurHonour", "OVERRIDE", num) } end)
	ours("^your armour, evasion and energy shield are zero$", { mod("Armour", "MORE", -100), mod("Evasion", "MORE", -100), mod("EnergyShield", "MORE", -100) })
	local function has(name, mods) ours("^has " .. name .. "$", mods) end
	has("honed claws", { foe(mod("Damage", "MORE", 30)) })
	has("fright mask", { foe(mod("Damage", "MORE", -20)) })
	has("blunt sword", { mod("Damage", "MORE", -40), minions(mod("Damage", "MORE", -40)) })
	has("ornate dagger", { mod("Damage", "MORE", 50), minions(mod("Damage", "MORE", 50)) })
	has("hare foot", { mod("MovementSpeed", "INC", 40) })
	has("worn sandals", { asks("conditionBeenHitRecently"), mod("MovementSpeed", "MORE", -30, when("BeenHitRecently")) })
	has("spiked shell", { foe(mod("Life", "INC", 50)) })
	has("sanguine vial", { foe(mod("Life", "MORE", -30)) })
	has("hungry fangs", { mod("OurLostOnHit", "BASE", 5) })
	has("dishonoured tattoo", { asks("conditionLowLife"), mod("DamageTaken", "INC", 100, when("LowLife")) })
	has("viscous ichor", { foe(mod("ActionSpeed", "INC", -15)) })
	has("lustrous lacquer", { mod("Armour", "MORE", 50), mod("Evasion", "MORE", 50), mod("EnergyShield", "MORE", 50) })
	has("untouchable", { mod("OurCurseOnYou", "LIST", { name = "Enfeeble", value = 20 }) })
	has("fiendish wings", { foe(mod("Speed", "INC", 25)), foe(mod("MinimumActionSpeed", "MAX", 100)) })
	has("iron manacles", { mod("Evasion", "MORE", -100) })
	has("sharpened arrowhead", { mod("Armour", "MORE", -100) })
	has("shattered shield", { mod("EnergyShield", "MORE", -50) })
	has("corrosive concoction", { mod("Armour", "MORE", -100), mod("Evasion", "MORE", -100), mod("EnergyShield", "MORE", -100) })
	has("orbala statuette", { mod("OurHonour", "MORE", 25) })
	has("weakened flesh", { mod("OurHonour", "MORE", -25) })
	has("orbala's leathers", { asks("conditionOurHonourRevived"), mod("OurHonour", "MORE", -50, when("OurHonourRevived")) })
	has("pledge to the powerful", { asks("enemyIsBoss"), foe(mod("OurHonourLost", "MORE", -50, when("Unique"))), foe(mod("OurHonourLost", "MORE", 100, whenNot("Unique"))) })
	nothing("your Relics' own lines are made larger or smaller by it: paste the Relics with it, and theirs are", { "^has enchanted urn$", "^has forgotten traditions$", "^has orb of negation$" })
	nothing("it gives Honour back, and changes neither how much you can have nor how fast you lose it", { "^%d+%% %a+ honour restored$", "^restore %d+ honour .+$", "^cannot restore honour$", "^has adrenaline vial$", "^has earned honour$", "^has fountain of youth$", "^has honoured challenger$", "^has suspected sympathiser$", "^has haemorrhage$", "^has branded balbalakh$" })
	nothing("it saves you once, or for a moment; how much you can take is counted without it", { "^has sekhema's cloak$", "^has glowing orb$", "^has moment's peace$", "^has garukhan's favour$", "^has ahkeli's guard$", "^%d+%% chance if you were to lose all your honour to have %d+ honour instead$" })
	nothing("it can end the Trial at once, however much Honour you have", { "^has ghastly scythe$" })
	nothing("about Traps: no Trap's damage is worked out", { "^traps deal %d+%% %a+ damage$", "^has dark pit$", "^has black pearl$", "^has deadly snare$", "^has imperial seal$", "^has lustrous pearl$", "^has rapid quicksand$" })
	nothing("Physical Damage dealt to you between fights, once", { "^has death toll$", "^has spiked exit$" })
	nothing("about Sacred Water, Keys, the Merchant or a Shrine, not about a fight", { "^.*sacred water.*$", "^%d+%% %a+ merchant prices$", "^the merchant has .+$", "^%d+%% chance for each of your keys .+$", "^when you gain a key .+$", "^%d+%% increased quantity of %a+ dropped by monsters$",
		"^has balbala's gift$", "^has chipped dice$", "^has costly aid$", "^has diverted river$", "^has exhausted wells$", "^has flooding rivers$", "^has gate toll$", "^has leaking waterskin$", "^has low rivers$", "^has mirror of fortune$", "^has pledge to the deserted$", "^has pledge to the guileful$",
		"^has raincaller$", "^has reparations$", "^has sacred mirror$", "^has season of famine$", "^has silver tongue$", "^has trade tariff$", "^has tradition's demand$", "^has unquenched thirst$", "^has upward path$", "^has winter drought$" })
	nothing("about which rooms you see on the Trial Map", { "^.*rooms? .*on the trial map$", "^has all%-seeing eye$", "^has black smoke$", "^has golden smoke$", "^has purple smoke$", "^has red smoke$", "^has scrying crystal$", "^has veiled sight$", "^has deceptive mirror$", "^has tattered blindfold$" })
	nothing("it decides which Boons and Afflictions you get: those that change a fight count by their own names", { "^%d+%% chance to avoid gaining an affliction$", "^cannot have boons$", "^has crystal shard$", "^has dekhara's necklace$", "^has glass shard$", "^has holy water$", "^has myriad aspersions$", "^has pledge to the afflicted$", "^has silver chalice$", "^has unassuming brick$" })
	nothing("it kills the next few monsters at once, but no Boss", { "^has assassin's blade$" })
	nothing("you cannot act or move while it holds you; it changes no damage or defence number", { "^has chiselled stone$" })
	nothing("it only slows how fast you walk or pushes you back; no damage or defence number uses that", { "^has chains of binding$", "^has rusted mallet$" })
	nothing("no such Boon or Affliction can be had in this game", { "^has unused$", "^has wooden effigy$", "^has ?$" })
	nothing("left over from an older Trial: no Relic of this game can have it", { "^[%+%-]?%d+%%? resolve .+$", "^%d+%% .+ resolve .+$", "^resolve aegis .+$", "^resolve mitigation .+$", "^.*aureus coins.*$", "^.*herald of the scourge.*$", "^damage taken cannot be absorbed$", "^%d+%% .*chance to avoid honour loss .+$" })
	nothing("what may be used where, or what it costs to use", { "^cannot be used with trials below level %d+$", "^this item is destroyed when applied to a trial$", "^sacrifice up to .+ to receive double on trial completion$" })
	nothing("about what a Boss or Chest drops", { "^zarokh, the temporal drops .+$", "^chest drops .+$" })

	---------------------------------------------------------------- all the others, and why
	nothing("it goes with the line above it, which counts", { "^after killing a rare or unique monster$" })
	nothing("Charges do nothing by themselves, and how monsters spend theirs is not known", { "^monsters gain an? %a+ charge on hit$", "^monsters gain %d+ %a+ charges? every .+$" })
	nothing("how many Charges you have left is asked under Settings", { "^monsters steal power, frenzy and endurance charges on hit$", "^monsters have %d+%% chance to steal .+ charges on hit$", "^monsters have %d+%% chance to remove charges on hit$" })
	nothing("Charges your Flasks lose or do not get from kills: only what they gain by themselves is counted", { "^monsters do not grant flask charges when slain$", "^monsters have %d+%% chance to remove a flask charge on hit$", "^%d+ flask charges recovered every .+$" })
	nothing("how far or how often it reaches you, not how hard it hits", { "^monsters fire %d+ additional projectiles$", "^monsters' skills chain %d+ additional times$", "^monsters have %d+%% increased area of effect$", "^unique boss has %d+%% increased area of effect$", "^projectiles move at %d+%% reduced speed$" })
	nothing("how fast something walks; no damage or defence number uses that", { "^%d+%% %a+ monster movement speed$", "^monsters have %d+%% %a+ movement speed$", "^monsters have %d+%% %a+ movement speed while on low life$", "^monsters hinder on hit with spells$", "^monsters have %d+%% chance to hinder on hit with spells$", "^monsters inflict %d+ grasping vines? on hit$", "^area has patches of tar$" })
	nothing("no enemy's own healing is counted", { "^every %d+ seconds, runic monsters regenerate .+$", "^%a+ monsters in this area regenerate .+$", "^area has patches of consecrated ground$" })
	nothing("it happens before the fight, or on a monster's death", { "^freezes you when activated$", "^ignites you when activated$", "^detonates nearby corpses$", "^explodes$", "^monsters drop burning ground on death$" })
	nothing("how long it lasts, not how strong it is", { "^buffs on players expire %d+%% faster$", "^%d+%% increased duration of shrine effects .+$" })
	nothing("the lines of the Waystone itself show what it comes to", { "^waystones have %d+%% .+ effect of .+ modifiers$" })
	nothing("Taunting is not a part of any number", { "^monsters cannot be taunted$" })
	nothing("the extra Skills of a Strongbox have no damage in the game's own data that could be used", { "^casts firestorm$", "^casts ice nova$", "^casts chaos barrages$", "^casts lightning storms$", "^summons skeletons$", "^summons volatile crags$", "^spreads caustic ground$" })
	nothing("which modifier the monster gets is not known beforehand", { "^guarding rare monsters have an additional .+$", "^rare monsters have .+ modifiers?$", "^natural rare monsters in area have .+$", "^unique monsters have %d+ additional rare modifiers?$", "^map bosses have %d+ additional modifiers?$", "^rare monsters have a %d+%% .+ modifiers?$", "^rare monsters in map have .+$", "^map has %d+ additional random modifiers?$",
		"^fallen monster gains .+$", "^abyssal monsters .*have increased difficulty and reward .+$", "^monsters are immune to randomly chosen .+$" })
	nothing("left over from the first game: nothing in this one can have it", { "^area contains .*labyrinth trial.*$", "^%d+%% .+ labyrinth traps.*$", "^labyrinth .+$", "^players in the labyrinth .+$", "^izaro deals .+$", "^izaro has .+$", "^izaro will .+$", "^.*divine font.*$", "^.*offering to the goddess$", "^.* each time they are revived$", "^.* each time they have been revived$", "^monsters .+ scorch$", "^monsters .+ brittle$", "^monsters .+ sapped$", "^players' vaal skills .+$", "^players gain an additional vaal soul on kill$", "^players are cursed with punishment$", "^players have point blank$",
		"^monsters reflect hexes$", "^monsters are unaffected by shock$", "^%d+%% reduced effect of non%-damaging ailments on monsters$", "^monsters remove %d+%% of mana on hit$", "^monsters take %d+%% less damage$", "^players gain soul eater .+$", "^players gain .+ from slain rare monsters .+$", "^players can only deal damage .+$", "^other players are classified as enemies$", "^area has patches of burning ground$", "^area has patches of desecrated ground$", "^players in area have mounting greed$" })
	nothing("Rewards, monsters and events of the map, not the fight itself", { "^area [abcipu]%a+ .+$", "^area has %d.+$", "^area has a .+$", "^area has patches of .+$", "^area has damaging .+$", "^area has increased .+$", "^areas have .+$", "^areas can contain essences$", "^areas contain .+$", "^areas which .+$", "^areas with .+$", "^map .+$", "^maps .+$", "^your .*maps .+$", "^abysse?s? .+$", "^abyss pits .+$", "^abyss cracks .+$", "^abyssal monsters grant .+$", "^breach.+$", "^delirium .+$", "^delirious .+$", "^expeditions? .+$", "^ritual altars? .+$", "^ritual favours? .+$", "^favours .+$", "^rerolling favours .+$", "^deferring favours .+$", "^revived monsters .+$", "^restless dead$",
		"^contains .+$", "^contained .+$", "^area's .+$", "^map's .+$", "^guarded by .+$", "^strongbox.+$", "^vaal vessel .+$", "^verisium .+$", "^an? verisium .+$", "^all verisium .+$", "^unstable breaches .+$", "^wombgifts .+$", "^slaying .+$", "^the first .*unearthed .+$", "^the first %d+ possessed .+$", "^foretold .+$", "^harvests? .+$", "^legion .+$", "^metamorph.+$", "^blight encounters .+$", "^remnants have .*additional suffix modifier$", "^unique boss .+$", "^unique monsters drop .+$",
		"^map bosses .+$", "^rogue exiles .+$", "^final map boss .+$", "^final boss .+$", "^item quantity .+$", "^modifiers to item quantity .+$", "^items cannot .+$", "^items dropped by .+$", "^items found in .+$", "^found items .+$", "^monsters grant .+$", "^monsters from .+$", "^monsters drop .+$", "^monsters have .+ corruption$", "^monsters sacrificed .+$", "^monsters imprisoned .+$", "^monsters fracture$", "^monsters and bosses invade .+$", "^monsters in area are at least magic$", "^runic monsters .+$",
		"^natural inhabitants .+$", "^rare monsters are .+$", "^players cannot gain or lose experience$", "^powerful shrines .+$", "^powerful tempests .+$", "^shrines .+$", "^tormented .+$", "^chests .+$", "^all chests .+$", "^all items dropped .+$", "^all metamorph .+$", "^amalgamations .+$", "^ailith .+$", "^adds .+ to a map.*$", "^empowers the map boss .+$", "^can be reopened %d+ times$", "^can be anointed up to %d+ times$", "^can reroll .+$", "^can only be applied .+$", "^cannot be applied .+$", "^completing the tower .+$", "^if map was .+$",
		"^%d+ additional maps drop .+$", "^an additional map drops .+$", "^%d+ additional rare monsters are .+$", "^%d+ extra packs? .+$", "^%d+%% chance .+ in map$", "^%d+%% chance to add .+$", "^%d+%% chance for blight .+$", "^%d+ uses? remaining$", "^%d+%% %a+ .*in map.*$", "^%d+%% %a+ .*in area$", "^%d+%% %a+ .*in this area.*$", "^%d+%% %a+ .*in your .*maps$",
		-- ("Rarity of Items found" and "Quantity of Gold Dropped by Slain Enemies" are lines of worn gear too: not these)
		"^%d+%% %a+ %a+ of items dropped by map bosses$", "^%d+%% %a+ %a+ of items dropped by monsters$", "^%d+%% %a+ %a+ of items dropped from .+$", "^%d+%% %a+ %a+ of items contained .+$", "^%d+%% %a+ %a+ of items found in .+$", "^%d+%% %a+ %a+ of contained items$",
		"^%d+%% %a+ quantity of artifacts .+$", "^%d+%% %a+ quantity of expedition .+$", "^%d+%% %a+ quantity of exotic .+$", "^%d+%% %a+ quantity of waystones .+$", "^%d+%% %a+ quantity of breach .+$",
		"^%d+%% %a+ number of magic monsters$", "^%d+%% %a+ number of rare monsters$", "^%d+%% %a+ number of monster packs$", "^%d+%% %a+ number of runic .+$", "^%d+%% %a+ number of expedition .+$", "^%d+%% %a+ amount of %a+ chests$", "^%d+%% %a+ stack size of .+$", "^%d+%% %a+ expedition explosive .+$", "^%d+%% %a+ tablets found .+$", "^%d+%% %a+ pack size$", "^%d+%% %a+ magic pack size$", "^%d+%% %a+ monster rarity$", "^%d+%% %a+ rewards$", "^%d+%% more magic and rare monsters$", "^%-?%d+%% increased experience gain$",
		"^%+%d+ chest level$", "^%+%d+ to monster level of area$", "^monster level: %d+$", "^%+%d+ verisium remnants? .+$", "^blood from slain .+$", "^excavated .+$", "^each legion .+$", "^lanes of .+$", "^harbingers .+$", "^catalysts .+$", "^cost of building .+$", "^costs %d+ gold to open$", "^gold cost .+$", "^create a copy .+$", "^lifeforce .+$", "^minimap is revealed$", "^non%-unique heist .+$", "^oils found .+$",
		"^quality bonus of .+$", "^splinters and .+$", "^this area's .+$", "^the labyrinth's .+$", "^caches of .+$", "^atziri's influence$", "^awards an? .+$", "^ancient talismans .+$", "^living weapons$", "^life, mana, energy shield and flasks .+$", "^stashes cannot .+$", "^shrouded in .+$", "^transmogrification$", "^maven .+$", "^next area .+$", "^revives .+$", "^dormant construct$", "^drops items .+$", "^you will receive .+$", "^dnt%-unused haunted .+$", "^dnt%-unused life recovery .+$", "^dnt%-unused protected .+$", "^dnt%-unused summons .+$", "^dnt%-unused undead .+$", "^rare monsters are bloodbound$",
		"^monsters gain an additional .+$" })
	return
end

------------------------------------------------------------ settings
local check, count = L.check, L.count
local function offer(o, name) o.ourOffer = name return o end
local function none(modList, val) if val and val ~= "NONE" then modList:NewMod("Condition:" .. val, "FLAG", true, "Config", { type = "Condition", var = "Effective" }) end end
return {
	offer({ var = "ourFoeKind", type = "list", label = "What kind of monster is the enemy?", tooltip = "Some lines of a map are only about one kind of monster. They count when the enemy is one.",
		list = { { val = "NONE", label = "None of these" }, { val = "OurFoeAbyssal", label = "Abyssal Monster" }, { val = "OurFoeBreach", label = "Breach Monster" }, { val = "OurFoeRunic", label = "Runic Monster (Expedition)" }, { val = "OurFoeStrongbox", label = "Strongbox Monster" }, { val = "OurFoeZarokh", label = "Zarokh, the Temporal" },
			{ val = "OurFoeExile", label = "Rogue Exile" }, { val = "OurFoeHumanoid", label = "Humanoid" }, { val = "OurFoeConstruct", label = "Construct" }, { val = "OurFoeHarvest", label = "Harvest Monster" }, { val = "OurFoeLegion", label = "Legion Monster" }, { val = "OurFoeMetamorph", label = "Metamorph" } },
		apply = function(val, _, enemyModList) none(enemyModList, val) end }, "OurFoeAbyssal"),
	offer(count("multiplierOurClosedPits", "# of Abyss Pits you closed:", "OurClosedPits", "Each makes Abyssal Monsters tougher. Left empty, none is counted."), "OurClosedPits"),
	offer(count("multiplierOurMonsterSouls", "# of Souls the Rare Monster has eaten:", "OurMonsterSouls", "Each gives it 1% increased Skill Speed and 2% less Damage taken, up to 50. Left empty, none is counted."), "OurMonsterSouls"),
	offer(count("multiplierOurSouls", "# of Souls you have eaten:", "OurSouls", "Each gives you 1% increased Skill Speed, up to 50. Left empty, none is counted."), "OurSouls"),
	offer(count("multiplierOurArmourBreaks", "# of Hits that broke your Armour:", "OurArmourBreaks", "Each takes a part of the enemy's Physical Damage off your Armour, until none is left. Left empty, none is counted."), "OurArmourBreaks"),
	offer(check("conditionOurMaimed", "Are you Maimed?", "Maimed", "15% reduced Evasion Rating, and you walk slower."), "OurMaimed"),
	offer(check("conditionOurMarkedForDeath", "Are you Marked for Death?", "OurMarkedForDeath", "You take 50% increased Damage."), "OurMarkedForDeath"),
	offer(check("conditionOurMapCursed", "Does one of the map's Curse zones have you?", "OurMapCursed", "Its Curse stays on you for 20 seconds."), "OurMapCursed"),
	offer({ var = "ourMapCurse", type = "list", label = "Which Curse did the monsters put on you?", tooltip = "They pick one at random.",
		list = { { val = "NONE", label = "None" }, { val = "OurCurseEnfeeble", label = "Enfeeble" }, { val = "OurCurseTemporalChains", label = "Temporal Chains" }, { val = "OurCurseElementalWeakness", label = "Elemental Weakness" }, { val = "OurCurseVulnerability", label = "Vulnerability" }, { val = "OurCurseDespair", label = "Despair" } },
		apply = function(val, modList) none(modList, val) end }, "OurCurseEnfeeble"),
	offer(check("conditionOurOnSiphonGround", "Do you stand on Mana Siphoning Ground?", "OurOnSiphonGround", "It drains your Mana and deals Lightning Damage to you."), "OurOnSiphonGround"),
	offer(check("conditionOurHonourRevived", "Were you revived at 0 Honour?", "OurHonourRevived"), "OurHonourRevived"),
}
