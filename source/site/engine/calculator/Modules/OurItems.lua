-- What worn items, runes and jewels say that counted for nothing, or was not read at all (27 Dec 2026: every line of every unique, rune
-- and modifier tried one by one, tools/test_every_item.py). tools/eng_patch.py copies this file to Modules/OurItems.lua. It is loaded
-- twice: at the end of rules.lua (the lines) and at the end of config.lua (what a line leaves open: a setting, off or empty at first).
-- A setting with ourOffer shows whenever a line of the build asks for it, on the other weapon set too (headless.lua, engConfigOptions).
local part, L = ...

-- Possessed by a Spirit: the numbers are the game's keyword help. The animals it sends, and the Wolf's broken Armour, are in no number.
local spirits = {
	{ "Bear", "30% increased Life Regeneration Rate", "60% increased Stun Threshold", "60% increased Stun Buildup", "8% reduced Damage taken" },
	{ "Boar", "Gain 20% of Damage as Extra Physical Damage", "50% increased Magnitude of Bleeding you inflict", "8% reduced Damage taken" },
	{ "Cat", "60% increased Evasion Rating", "30% increased Critical Hit Chance", "10% increased Skill Speed", "5% increased Movement Speed" },
	{ "Owl", "25% increased Energy Shield Recharge Rate", "30% increased Damage", "Gain 20% of Damage as Extra Cold Damage" },
	{ "Ox", "50% reduced Slowing Potency of Debuffs on You", "60% increased Elemental Ailment Threshold", "60% increased Armour", "8% reduced Damage taken" },
	{ "Primate", "+23% to Chaos Resistance", "+3% to Maximum Chaos Resistance", "Minions deal 30% increased Damage" },
	{ "Serpent", "Gain 20% of Damage as Extra Chaos Damage", "50% increased Magnitude of Poison you inflict", "30% increased Damage" },
	{ "Stag", "+3% to all Maximum Elemental Resistances", "10% increased Skill Speed", "5% increased Movement Speed", "Gain 20% of Damage as Extra Lightning Damage" },
	{ "Wolf", "10% increased Skill Speed", "5% increased Movement Speed" },
}
local function spirit(name, tag)
	local out = {}
	for _, s in ipairs(spirits) do
		if s[1]:lower() == name:lower() then
			for i = 2, #s do
				local list, extra = modLib.parseMod(s[i])
				if not list or extra then error("OurItems: not read: " .. s[i], 0) end
				for _, m in ipairs(copyTable(list)) do
					if tag then m[#m + 1] = copyTable(tag) end
					out[#out + 1] = m
				end
			end
		end
	end
	return out
end

if part == "rules" then
	local mod, flag, special, none, of, ours = L.mod, L.flag, L.special, L.none, L.of, L.ours
	local bor = OR64
	local function when(var) return { type = "Condition", var = var } end
	local inHand = when("{Hand}Attack")
	local companion = { type = "SkillType", skillType = SkillType.CreatesCompanion }

	-- (rules.lua had these as read and counting for nothing)
	for _, p in ipairs({ "^possessed by spirit of the (%a+) for (%d+) seconds on use$", "^gain [%d%.]+%% of damage as chaos damage per undead minion$",
		"^[%d%.]+%% reduced critical spell damage bonus per critical hit you've dealt with spells recently$" }) do special[p] = nil end

	-- Rite of Passage: for some seconds after a kill, so asked (and which one: a guide seldom says). Edyrn's Tusks: always
	special["^possessed by spirit of the (.+) for (%d+) seconds on use$"] = { flag("OurSpiritCharm", when("OurSpiritAsked")) }
	special["^possessed by spirit of the (%a+)$"] = function(_, name) return spirit(name, { type = "Condition", var = "OurSpirit" .. name:gsub("^%l", string.upper), neg = true }) end

	-- Rune of Accumulation: as Olrovasara, on the weapon it is in
	special["^on hitting an enemy, gains maximum added cold damage equal to the enemy's power for (%d+) seconds, up to a total of (%d+)$"] = function(_, _, most)
		return { mod("ColdMax", "BASE", 1, nil, ModFlag.Attack, 0, inHand, of("OurAccumulation", tonumber(most))) }
	end

	-- against Parried enemies: the calculator's own switch for it
	special["^critical hit chance is lucky against parried enemies$"] = { flag("CritChanceLucky", when("ParryActive")) }
	special["^(%d+)%% increased freeze buildup inflicted on parried targets$"] = function(num) return { mod("EnemyFreezeBuildup", "INC", num, when("ParryActive")) } end

	-- for each of something: how many is asked
	special["^gain ([%d%.]+)%% of damage as chaos damage per undead minion$"] = function(num) return { mod("DamageGainAsChaos", "BASE", num, of("OurUndeadMinions")) } end                          -- The Dark Defiler
	special["^%+(%d+)%% chance to block per undead minion$"] = function(num) return { mod("BlockChance", "BASE", num, of("OurUndeadMinions")) } end                                                 -- Bonemeld
	special["^%+(%d+) to armour per undead minion$"] = function(num) return { mod("Armour", "BASE", num, of("OurUndeadMinions")) } end
	special["^(%d+)%% increased movement speed while sprinting per persistent minion$"] = function(num) return { mod("MovementSpeed", "INC", num, when("Sprinting"), of("OurPersistentMinions")) } end  -- Carved Majesty
	special["^%+(%d+) to deflection rating per (%d+) missing energy shield$"] = function(num, _, div) return { mod("DeflectionRating", "BASE", num, { type = "Multiplier", var = "OurMissingShield", div = tonumber(div) }) } end      -- Forgotten Warden
	special["^companions deal (%d+)%% more damage for each different type of dead companion you have$"] = function(num)      -- Idol of Greust
		return { mod("MinionModifier", "LIST", { mod = mod("Damage", "MORE", num, { type = "Multiplier", var = "OurDeadCompanions", actor = "parent" }) }, companion) }
	end
	-- Packleader (keyword help): "gain 6% more Damage for each Melee Attack you've used in past 8 seconds, up to 30%"
	special["^packleader$"] = { mod("MinionModifier", "LIST", { mod = mod("Damage", "MORE", 6, { type = "Multiplier", var = "OurMeleeAttacks", limit = 5, actor = "parent" }) }, companion) }
	-- Wayfarer (keyword help): "+5 to Armour and Evasion Rating" and "+1% to Elemental Resistances per Waypoint Discovered"
	special["^wayfarer$"] = { mod("Armour", "BASE", 5, of("OurWaypoints")), mod("Evasion", "BASE", 5, of("OurWaypoints")), mod("ElementalResist", "BASE", 1, of("OurWaypoints")) }
	special["^(%d+)%% reduced critical spell damage bonus per critical hit you've dealt with spells recently$"] = function(num) return { mod("CritMultiplier", "INC", -num, nil, ModFlag.Spell, 0, of("OurSpellCrits")) } end      -- Seed of Cataclysm

	-- if or while: asked
	special["^regenerate ([%d%.]+)%% of maximum life per second if you have used a command skill recently$"] = function(num) return { mod("LifeRegenPercent", "BASE", num, when("OurCommandRecently")) } end      -- Emergent Instinct
	special["^prevent %+(%d+)%% of damage from deflected hits if you've deflected no hits recently$"] = function(num) return { mod("DeflectEffect", "BASE", num, when("OurNoDeflect")) } end      -- Carved Cunning
	special["^prevent %+(%d+)%% of damage from deflected hits while you have a magic barrier$"] = function(num) return { mod("DeflectEffect", "BASE", num, when("OurMagicBarrier")) } end          -- Stalwart Ode
	special["^%+(%d+)%% to maximum block chance if you've blocked a hit with a blocking skill recently$"] = function(num) return { mod("BlockChanceMax", "BASE", num, when("BlockedRecently")) } end      -- Carved Mischief
	special["^enemies which are on full life cannot evade your hits$"] = { flag("CannotBeEvaded", { type = "ActorCondition", actor = "enemy", var = "FullLife" }) }                                -- Carved Cunning
	special["^ambushing hits inflict poison$"] = { mod("PoisonChance", "BASE", 100, nil, ModFlag.Attack, 0, when("Ambushing")) }                                                                    -- Atsak's Sight
	special["^ambushing hits with this weapon inflict bleeding$"] = { mod("BleedChance", "BASE", 100, nil, ModFlag.Attack, 0, inHand, when("Ambushing")) }                                          -- Midnight Dirk
	special["^bow attacks that sacrifice a minion gain (%d+)%% of damage as extra physical damage$"] = function(num) return { mod("DamageGainAsPhysical", "BASE", num, nil, bor(ModFlag.Attack, ModFlag.Bow), 0, when("OurMinionSacrificed")) } end      -- Spinehail
	special["^minions in your presence have onslaught while you are on low runic ward$"] = { mod("MinionModifier", "LIST", { mod = flag("Condition:Onslaught") }, when("LowRunicWard")) }                 -- Warding Rune of Bodyguards

	-- always on
	special["^inflicts bleeding on hit$"] = { mod("BleedChance", "BASE", 100, nil, ModFlag.Attack, 0, inHand) }                                            -- The Blood Thorn
	special["^gains (%d+) to (%d+) added chaos damage per rage$"] = function(_, a, b)                                                                          -- Dark Blade
		return { mod("ChaosMin", "BASE", tonumber(a), nil, ModFlag.Attack, 0, inHand, { type = "Multiplier", var = "RageEffect" }), mod("ChaosMax", "BASE", tonumber(b), nil, ModFlag.Attack, 0, inHand, { type = "Multiplier", var = "RageEffect" }) }
	end
	special["^physical damage from hits also contributes to shock chance$"] = { flag("PhysicalCanShock") }                                                    -- Gatecrasher
	special["^(%d+)%% of chaos damage from hits taken as damage of a random element$"] = function(num)                                                         -- Emergent Possibility: a third each on average
		return { mod("ChaosDamageFromHitsTakenAsFire", "BASE", num / 3), mod("ChaosDamageFromHitsTakenAsCold", "BASE", num / 3), mod("ChaosDamageFromHitsTakenAsLightning", "BASE", num / 3) }
	end
	special["^gain maximum energy shield equal to (%d+)%% of total strength requirements of equipped armour items$"] = function(num)                        -- Emergent Vigour
		return { mod("EnergyShield", "BASE", 1, { type = "PercentStat", statList = { "StrRequirementsOnHelmet", "StrRequirementsOnBody Armour", "StrRequirementsOnGloves", "StrRequirementsOnBoots" }, percent = num, floor = true }),
			mod("EnergyShield", "BASE", 1, { type = "PercentStat", stat = "StrRequirementsOnWeapon 2", percent = num, floor = true }, when("UsingShield")) }
	end

	-- the calculator reads these into a name nothing in its maths asks for
	ours("^minions take (%d+)%% of physical damage as (%a+) damage$", function(num, _, el)      -- (damage they deal, it thought)
		return { mod("MinionModifier", "LIST", { mod = mod("PhysicalDamageTakenAs" .. el:gsub("^%l", string.upper), "BASE", num) }) }
	end)
	for _, name in ipairs({ "EyeOfInnocenceSelfDamage", "GuardFromManaFlaskRecovery", "DazeChance", "InfusionMax", "FireInfusionMax", "ColdInfusionMax", "LightningInfusionMax" }) do none(name) end
	ours("^skills gain (%d+)%% of damage as chaos damage per (%d+) life cost$", function(num, _, div) return { mod("DamageGainAsChaos", "BASE", num, { type = "PerStat", stat = "LifeCost", div = tonumber(div) }) } end)      -- The Burden of Shadows
	ours("^all damage with this weapon causes electrocution buildup$", function()                                                                                      -- Brain Rattler
		local out = {}
		for _, t in ipairs({ "Physical", "Fire", "Cold", "Lightning", "Chaos" }) do out[#out + 1] = flag(t .. "CanElectrocute", when("{Hand}Attack")) end
		return out
	end)

	-- A rune, soul core or idol whose sentence stands on two lines (Classes/Item.lua): the calculator read each half alone, so neither. The game's
	-- order numbers mark the second half (8365, 8365.1). Halves it can read stay as they are
	special["^gain (%d+)%% of damage as extra damage of a random element per rune socketed in equipped items$"] = function(num) return { mod("DamageGainAsRandom", "BASE", num, of("OurRunesInEquipment")) } end      -- Emergent Possibility
	local whole = setmetatable({}, { __mode = "k" })
	local function reads(line)
		local list, extra = modLib.parseMod(line)
		for _, m in ipairs(list and not extra and list or {}) do if not (ourNoMaths or {})[m.name] then return true end end
		return false
	end
	local function joined(t)
		local out, order = {}, {}
		for i, line in ipairs(t) do
			local o = t.statOrder and t.statOrder[i] or nil
			local both = o and o % 1 ~= 0 and #out > 0 and not reads(line) and (out[#out] .. " " .. line:gsub("^%s+", ""))
			if both and reads(both) then out[#out] = both else out[#out + 1], order[#out + 1] = line, o end
		end
		out.statOrder = t.statOrder and order
		return setmetatable(out, { __index = t })
	end
	function ourWholeRunes(mods)
		for i, m in ipairs(mods) do
			if not whole[m] then whole[m] = joined(m); if m.bonded then whole[m].bonded = joined(m.bonded) end end
			mods[i] = whole[m]
		end
		return mods
	end
	-- Two of the same: the calculator adds up every number of the line, so "+4 per 10 Runic Ward" twice became "+8 per 20", which is one of them
	function ourRuneAlone(line) return tostring(line):find(" per %d") and true or false end
	return
end

local check, count = L.check, L.count
local function offer(o, name) o.ourOffer = name return o end
local choices = { { val = "NONE", label = "None" } }
for _, s in ipairs(spirits) do choices[#choices + 1] = { val = s[1], label = "The " .. s[1] } end
return {
	{ var = "ourSpirit", type = "list", label = "Which Spirit possesses you (Rite of Passage)?", ifCond = "OurSpiritAsked", ourOffer = "OurSpiritAsked", list = choices,
		tooltip = "The charm says which Spirit it gives. It possesses you for some seconds each time the charm is used, so this shows those moments and not a whole fight. The spirit animals it sends out are not counted.",
		apply = function(val, modList, enemyModList)
			for _, m in ipairs(spirit(val or "NONE", { type = "Condition", var = "Combat" })) do modList:AddMod(modLib.setSource(m, "Spirit Of The " .. val)) end
			if val and val ~= "NONE" then modList:NewMod("Condition:OurSpirit" .. val, "FLAG", true, "Config") end
		end },
	offer(count("multiplierOurAccumulation", "Maximum Cold Damage your Rune of Accumulation has gained:", "OurAccumulation", "Each Hit adds the enemy's Power for 20 seconds, up to 32 for each such rune. A boss has 20 Power, so two Hits are enough. Left empty, none is counted."), "OurAccumulation"),
	offer(count("multiplierOurUndeadMinions", "# of Undead Minions you have:", "OurUndeadMinions", "Skeletons, Zombies and Spectres of undead monsters are Undead. Left empty, none is counted."), "OurUndeadMinions"),
	offer(count("multiplierOurPersistentMinions", "# of Persistent Minions you have:", "OurPersistentMinions", "Those that stay until they die and then come back. Left empty, none is counted."), "OurPersistentMinions"),
	offer(count("multiplierOurMissingShield", "How much of your Energy Shield is missing:", "OurMissingShield", "Your maximum Energy Shield less what you have left. Left empty, none is missing."), "OurMissingShield"),
	offer(count("multiplierOurDeadCompanions", "# of different types of dead Companions you have:", "OurDeadCompanions", "Your other Companions deal more damage for each. Left empty, none is dead."), "OurDeadCompanions"),
	offer(count("multiplierOurMeleeAttacks", "# of Melee Attacks you used in the past 8 seconds:", "OurMeleeAttacks", "Each gives your Companions 6% more Damage, up to 30%, so 5 is the most that counts. Left empty, none is counted."), "OurMeleeAttacks"),
	offer(count("multiplierOurWaypoints", "# of Waypoints you have discovered:", "OurWaypoints", "Each gives +5 to Armour and Evasion Rating and +1% to Elemental Resistances. Left empty, none is counted."), "OurWaypoints"),
	offer(count("multiplierOurSpellCrits", "# of Critical Hits you dealt with Spells Recently:", "OurSpellCrits", "Seed of Cataclysm takes some of your Critical Damage Bonus away for each. Left empty, none is counted."), "OurSpellCrits"),
	offer(check("conditionOurCommandRecently", "Have you used a Command Skill Recently?", "OurCommandRecently"), "OurCommandRecently"),
	offer(check("conditionOurNoDeflect", "Have you Deflected no Hits Recently?", "OurNoDeflect"), "OurNoDeflect"),
	offer(check("conditionOurMagicBarrier", "Do you have a Magic Barrier?", "OurMagicBarrier", "You gain one when you inflict Parried."), "OurMagicBarrier"),
	offer(check("conditionOurMinionSacrificed", "Did your Bow Attack Sacrifice a Minion?", "OurMinionSacrificed", "It Sacrifices a random Reviving Minion for more Arrows and Extra Physical Damage."), "OurMinionSacrificed"),
}
