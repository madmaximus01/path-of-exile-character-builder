-- The gear lines that were left (27 Dec 2026, "keep going then"): each one gets a number from the game's own words, or is known to have
-- none and why (nothing). Loaded twice like items.lua, whose helpers and rules for settings it follows.
local part, L = ...

if part == "rules" then
	local mod, flag, special, ours = L.mod, L.flag, L.special, L.ours
	-- settings of config.lua that show for one Skill only: a line that goes by one brings it along
	local ASKS = { OurBlocks = "multiplierOurBlocks", OurMinionDeaths = "multiplierOurMinionDeaths", OurMinionsRevived = "conditionOurMinionsRevived" }
	local function asked(t, depth)
		if ASKS[t.var] then return ASKS[t.var] end
		for _, v in pairs(t) do local a = type(v) == "table" and depth < 5 and asked(v, depth + 1) if a then return a end end
	end
	do
		local plain = ours
		local function with(mods)
			local a = type(mods) == "table" and asked(mods, 0)
			if a then mods[#mods + 1] = flag("OurBrings:" .. a) end
			return mods
		end
		ours = function(p, what) return plain(p, type(what) == "function" and function(...) return with(what(...)) end or with(what)) end
	end
	-- how often a second: 0.5 is 0.5 (the calculator rounds a Multiplier down to a whole number; ourExact is in eng_hooks_gear.py)
	local RATE = {}
	for n in ("OurBoltsLoaded OurBunkerbusters OurDamageBlockedASecond OurEnduranceSpent OurGloryEvents OurOfferingDamage OurThornsASecond OurWarcriesAtRage OurWindBlades OurBlocks OurCorpsesASecond OurMinionDeaths OurComboASecond OurDeflectsASecond OurMaxRageASecond OurRemnantsASecond OurWarcriesASecond OurPowerSpent OurFrenzySpent"):gmatch("%S+") do RATE[n] = true end
	local function of(var, limit) return { type = "Multiplier", var = var, limit = limit, ourExact = RATE[var] } end
	local bor = OR64
	local ATTACK, SPELL, MELEE, PROJ = ModFlag.Attack, ModFlag.Spell, ModFlag.Melee, ModFlag.Projectile
	local TYPES, ELEMENTS = { "Physical", "Fire", "Cold", "Lightning", "Chaos" }, { "Fire", "Cold", "Lightning" }
	local function cap(s) return (s:gsub("^%l", string.upper)) end
	local function when(var) return { type = "Condition", var = var } end
	local function whenNot(var) return { type = "Condition", var = var, neg = true } end
	local function foe(var) return { type = "ActorCondition", actor = "enemy", var = var } end
	local function kind(name) return { type = "SkillType", skillType = SkillType[name] or name } end
	local function pct(stat, percent, actor) return { type = "PercentStat", stat = stat, percent = percent, actor = actor } end
	local inHand = when("{Hand}Attack")
	local function onEnemy(m, ...) return mod("EnemyModifier", "LIST", { mod = m }, ...) end
	local function minions(m, ...) return mod("MinionModifier", "LIST", { mod = m }, ...) end
	local function allies(m, ...) return mod("ExtraAura", "LIST", { onlyAllies = true, mod = m }, ...) end
	-- a line that can change no number of the build, and why; it is not named to the player as "not counted"
	ourNoNumber = ourNoNumber or {}
	local function nothing(why, list)
		for _, p in ipairs(list) do ourNoNumber[p] = why; ours(p, { flag("OurNoNumber") }) end
	end

	-- An effect you either have or not, however many lines give it: the lines only name it, and it is added once (CalcPerform: tools/eng_hooks_gear.py)
	ourOnce = ourOnce or {}
	local function gives(key, setting, ...) return { flag("OurOnce:" .. key, ...), setting and flag("OurBrings:" .. setting) or nil } end
	local function once(key, setting, patterns, mods)
		ourOnce[key] = mods
		for _, p in ipairs(patterns) do ours(p, gives(key, setting)) end
	end
	once("Defiler", "conditionOurDefiler", { "^%d+%% chance to gain %d+ defiler when you hit a rare or unique target with a bone skill$", "^every %d+ seconds, consume a corpse in your presence to gain %d+ defiler$" }, { mod("PhysicalDamage", "MORE", 10, nil, SPELL, 0, when("OurDefiler")) })
	-- Volatility (keyword help): it explodes after 4 seconds, and for 10 seconds each that did gives 1% of Damage as extra Chaos, 200 at most
	once("Volatility", "multiplierOurVolatilePower", { "^%d+%% chance to gain volatility on kill$", "^%d+%% chance to grant volatility on critical hit$", "^gain volatility on critical hit$", "^gain %d+ volatility when you kill an enemy affected by abyssal wasting$" },
		{ mod("DamageGainAsChaos", "BASE", 1, of("OurVolatilePower", 200)) })
	once("BloodOnYou", "conditionOurBloodOnYou", { "^losing life causes you to gain that much corrupted blood$", "^gain corrupted blood equal to %d+%% of your maximum life on hit$" }, { mod("OurLifeLossAgain", "BASE", 100, when("OurBloodOnYou")) })      -- (Life only: CalcDefence, tools/eng_hooks_gear.py)
	once("Fortified", "conditionOurFortified", { "^gain fortified when you block a hit while your shield is raised$", "^gain fortified when you block a hit with a quarterstaff blocking skill$" },
		{ mod("BlockChance", "BASE", 50, when("OurFortified")), mod("BlockChanceMax", "BASE", 50, when("OurFortified")), mod("StunThreshold", "MORE", 100, when("OurFortified")) })
	once("LifeOverflow", "multiplierOurLifeOverflow", { "^life leech can overflow maximum life$", "^life regeneration can overflow maximum life$" }, { mod("OurOverflowLife", "BASE", 1, of("OurLifeOverflow", 50)) })
	once("Challenge", "conditionOurRunefathersChallenge", { "^off%-hand hits inflict runefather's challenge$", "^inflicts runefather's challenge on enemies %d+ metres in front of you when raised, no more than once every %d+ seconds$" }, { mod("WarcryPower", "BASE", 5, when("OurRunefathersChallenge")) })
	-- Sundered Armour (keyword help): 25% more Physical damage from Hits on top of Fully Broken Armour
	once("Sundered", "conditionOurSundered", { "^%d+%% chance to sunder fully broken armour on hit$", "^inflict sundered armour on knocking back enemies with fully broken armour$" }, { onEnemy(mod("PhysicalDamageTaken", "INC", 25, nil, ModFlag.Hit), when("OurSundered")) })
	once("MoltenGold", "conditionOurMoltenGold", { "^inflicts molten gold on hit if you have heavy stunned a target in the past %d+ seconds$" }, { onEnemy(mod("PhysicalDamageTakenAsFire", "BASE", 50), when("OurMoltenGold")), onEnemy(mod("ColdDamageTakenAsFire", "BASE", 50), when("OurMoltenGold")), onEnemy(mod("LightningDamageTakenAsFire", "BASE", 50), when("OurMoltenGold")) })
	ourOnce.CompanionRage = { minions(mod("Damage", "MORE", 1, nil, ATTACK, 0, { type = "Multiplier", var = "OurCompanionRage", limit = 30, actor = "parent" }), kind("CreatesCompanion")) }
	ourOnce.AllyRage = { minions(mod("Damage", "MORE", 1, nil, ATTACK, 0, { type = "Multiplier", var = "OurCompanionRage", limit = 30, actor = "parent" }), { type = "SkillType", skillType = SkillType.CreatesCompanion, neg = true }) }
	-- Divine Strikes (keyword help): Strikes gain 15% of Damage as extra Lightning; the Splash Damage is for the others around
	ourOnce.DivineStrikes = { mod("DamageGainAsLightning", "BASE", 15, nil, ATTACK, 0, kind("Strike")) }

	---------------------------------------------------------------- what keeps you alive
	-- Guard: one Guard at a time, the highest; it takes the damage of Hits first. Each source holds for a few seconds, so whether it is up is asked
	local up = when("OurGuardUp")
	local function guard(value, ...)
		local limit = mod("GuardAbsorbLimit", "MAX", value, ...)
		limit[#limit + 1] = up
		return { mod("GuardAbsorbRate", "BASE", 100, up), limit }
	end
	ours("^gain (%d+) guard for [%d%.]+ seconds per combo expended when using skills$", function(num) return guard(num) end)                                    -- Duality
	ours("^gain guard equal to (%d+)%% of missing energy shield for %d+ seconds when you dodge roll$", function(num) return guard(num / 100, of("OurMissingShield")) end)      -- Decree of Flight
	ours("^maximum amount of guard is based on maximum energy shield instead$", { flag("GuardMaximumBasedOnEnergyShield") })
	ours("^sacrifice (%d+)%% of maximum life to gain that much guard when you dodge roll$", function(num) return guard(1, pct("Life", num)) end)                -- Citaqualotl's Thesis
	ours("^gain guard equal to (%d+)%% of maximum life for %d+ seconds on taking savage hit$", function(num) return guard(1, pct("Life", num)) end)             -- Carved Mischief
	ours("^every %d+ seconds, gain guard equal to (%d+)%% of maximum runic ward for %d+ seconds$", function(num) return guard(1, pct("Ward", num)) end)         -- Warding Rune of Protection
	ours("^when you stop sprinting, gain guard equal to (%d+)%% of maximum life per second spent sprinting, up to a maximum of (%d+)%%, for %d+ seconds$",      -- Emergent Protection
		function(num, _, most) return guard(1, pct("Life", num), of("OurSprintSeconds", tonumber(most) / num)) end)
	ours("^gain (%d+)%% of the total armour on your equipped items as guard for %d+ seconds every %d+ seconds$", function(num) return { mod("GuardAbsorbRate", "BASE", 100), mod("GuardAbsorbLimit", "MAX", num / 100, { type = "PerStat", stat = "ArmourOnAllArmourItems" }) } end)      -- (as long as it takes to come again: always up)
	ours("^(%d+)%% increased guard gained$", function(num) return { mod("OurGuardGained", "INC", num) } end)

	-- Unlucky damage of enemies: the lower of two rolls. A monster's Hit rolls 20% to either side of its middle (the game's MonsterTypes,
	-- DamageSpread 20 for all but a few), so the lower of two is a third of that under it on average: 6.67% less
	local function unlucky(types, ...)
		local out = {}
		for _, t in ipairs(types) do out[#out + 1] = onEnemy(mod("OurUnlucky" .. t, "BASE", 100), ...) end      -- (the conditions are yours, not the enemy's. All of it together 100% at most, and Lucky takes it away: CalcDefence)
		return out
	end
	ours("^damage of enemies hitting you is unlucky$", function() return unlucky({ "" }) end)
	ours("^damage of rare and unique enemies hitting you is unlucky$", { onEnemy(mod("OurUnlucky", "BASE", 100, when("RareOrUnique"))) })
	ours("^damage of enemies hitting you is unlucky while you are on low life$", function() return unlucky({ "" }, when("LowLife")) end)                        -- The Barrow Dweller
	ours("^damage of enemies hitting you is unlucky if your runic ward has been damaged recently$", function() return unlucky({ "" }, when("OurWardDamaged")) end)
	ours("^(%a+) damage of enemies hitting you is unlucky$", function(_, t) return unlucky({ cap(t) }) end)                                                     -- The Sunken Vessel, The Burrower
	ours("^(%a+) damage of enemies hitting you is unlucky during effect$", function(_, t) return unlucky({ cap(t) }, when("UsingCharm")) end)                   -- The Black Cat

	ours("^enemies in your presence gain (%d+)%% of their physical damage as extra (%a+) damage$", function(num, _, t) return { onEnemy(mod("PhysicalDamageGainAs" .. cap(t), "BASE", num)) } end)      -- Molten Tenet
	ours("^(%d+)%% of (%a+) damage prevented recouped as life$", function(num, _, t) return { mod("OurPreventedRecoup" .. cap(t), "BASE", num) } end)            -- (CalcDefence: tools/eng_patch.py)
	ours("^recover (%d+)%% of missing life before being hit by an enemy$", function(num) return { mod("OurMissingLifeBeforeHit", "BASE", num) } end)             -- Defiance of Destiny
	ours("^(%d+)%% chance to avoid death from hits$", function(num) return { mod("OurAvoidDeath", "BASE", num) } end)                                             -- The Barrow Dweller
	ours("^deflect all hits you take while you have endurance charges$", { flag("OurDeflectAll", { type = "MultiplierThreshold", var = "EnduranceCharge", threshold = 1 }) })      -- The Biting Gale
	ours("^gain deflection rating equal to (%d+)%% of missing armour$", function(num) return { mod("DeflectionRating", "BASE", num / 100, of("OurMissingArmour")) } end)            -- Pledge of Absolution
	ours("^chance to deflect hits is lucky if stealth has broken recently$", { flag("DeflectIsLucky", when("StealthBrokenRecently")) })                          -- Fidelio
	ours("^([%d%.]+)%% of damage taken from hits bypasses energy shield if energy shield is below half$", function(num)                                           -- The Unleashed
		local out = {}
		for _, t in ipairs(TYPES) do out[#out + 1] = mod(t .. "EnergyShieldBypass", "BASE", num, when("OurShieldBelowHalf")) end
		return out
	end)
	ours("^damage over time bypasses your energy shield$", { flag("OurDotBypassesES") })                                                                          -- The Black Doubt
	ours("^gain armour equal to (%d+)%% of life lost from hits in the past %d+ seconds$", function(num) return { mod("Armour", "BASE", num / 100, of("OurLifeLostToHits")) } end)      -- Guatelitzi's Thesis
	ours("^alternating every %d+ seconds: (%d+)%% increased armour (%d+)%% increased evasion rating$", function(num, _, ev)                                      -- The Knight-errant
		return { mod("Armour", "INC", num, when("OurArmourHalf")), mod("Evasion", "INC", tonumber(ev), when("OurEvasionHalf")) }
	end)
	ours("^runic ward recovery can overflow maximum runic ward$", { mod("OurOverflowWard", "BASE", 1, of("OurWardOverflow", 50)) })
	-- Fortified (keyword help): +50% to maximum Block chance and to Block chance, double Stun Threshold

	-- what comes back
	ours("^recover energy shield equal to (%d+)%% of armour over %d+ seconds when you block$", function(num) return { mod("EnergyShieldOnBlock", "BASE", 1, pct("Armour", num)) } end)      -- Aegis Aurora
	ours("^lose (%d+)%% of your maximum mana when you block$", function(num) return { mod("ManaOnBlock", "BASE", -1, pct("Mana", num)) } end)                     -- Stone of Lazhwar
	ours("^(%d+)%% of damage blocked is recouped as mana$", function(num) return { mod("ManaRecovery", "BASE", num / 100, of("OurDamageBlockedASecond")) } end)     -- Legacy of Alkem Eira
	ours("^damage blocked is recouped as mana$", { mod("ManaRecovery", "BASE", 1, of("OurDamageBlockedASecond")) })                                                -- Alkem Eira
	ours("^recover (%d+)%% of maximum life for each (%a+) charge consumed$", function(num, _, c) return { mod("LifeRecovery", "BASE", 1, pct("Life", num), of("Our" .. cap(c) .. "Spent")) } end)      -- Legacy of Kingsguard
	ours("^recover (%d+)%% of maximum runic ward when one of your reviving minions is killed$", function(num) return { mod("WardRecovery", "BASE", 1, pct("Ward", num), of("OurMinionDeaths")) } end)
	ours("^every (%d+) seconds, consume a nearby corpse to recover (%d+)%% of maximum life$", function(sec, _, num) return { mod("LifeRecovery", "BASE", 1 / sec, pct("Life", tonumber(num)), { type = "MultiplierThreshold", var = "NearbyCorpse", threshold = 1 }), mod("Multiplier:OurCorpsesASecond", "BASE", 1 / sec, { type = "MultiplierThreshold", var = "NearbyCorpse", threshold = 1 }) } end)      -- The Devouring Diadem
	ours("^every (%d+) seconds, recover (%d+) life for every ([%d%.]+) life recovery per second from regeneration$", function(sec, _, life, per) return { mod("OurLifeRegenAsRecovery", "BASE", tonumber(life) / tonumber(per) / sec) } end)      -- Igniferis
	ours("^you recoup (%d+)%% of damage taken by your offerings as life$", function(num) return { mod("LifeRecovery", "BASE", num / 100, of("OurOfferingDamage")) } end)      -- Citaqualotl's Thesis
	ours("^regenerate ([%d%.]+) life per second per (%d+) corrupted blood removed by your hits recently$", function(num, _, div) return { mod("LifeRegen", "BASE", num, { type = "Multiplier", var = "OurCorruptedBloodRemoved", div = tonumber(div) }) } end)      -- Viper's Pledge
	ours("^extracting impales causes you to recover (%d+)%% of extracted damage as life over %d+ seconds$", function(num) return { mod("OurExtractedAsLife", "BASE", num) } end)      -- Belmund's Bane
	ours("^(%d+)%% of damage taken from enemies with an open weakness recouped as life$", function(num) return { mod("LifeRecoup", "BASE", num, when("EnemyHasOpenWeakness")) } end)      -- The Master's Reach
	ours("^(%d+)%% of damage taken from enemies with an open weakness recouped as life and energy shield$", function(num) return { mod("LifeRecoup", "BASE", num, when("EnemyHasOpenWeakness")), mod("EnergyShieldRecoup", "BASE", num, when("EnemyHasOpenWeakness")) } end)
	ours("^take (%d+)%% of mana costs you pay for skills as physical damage$", function(num) return { mod("OurManaCostAsDamage", "BASE", num) } end)                -- Scold's Bridle
	ours("^lose (%d+) life when you use a skill$", function(num) return { mod("OurLifePerUse", "BASE", num) } end)                                                  -- Crown of Thorns
	ours("^sacrifice (%d+)%% of maximum life to gain that much energy shield when you cast a spell$", function(num) return { mod("OurLifeToShieldPerCast", "BASE", num) } end)      -- Demon Stitcher
	ours("^take physical damage equal to (%d+)%% of your maximum life when you use an attack$", function(num) return { mod("OurDamagePerAttack", "BASE", num) } end)  -- Hiltless
	ours("^sacrifice (%d+)%% of maximum energy shield when you attack$", function(num) return { mod("OurShieldPerAttack", "BASE", num) } end)
	ours("^sacrifice (%d+)%% of maximum life to gain half that much runic ward when you attack$", function(num) return { mod("OurLifePerAttack", "BASE", num), mod("OurWardPerAttack", "BASE", num / 2) } end)

	---------------------------------------------------------------- Allies in your Presence: your Minions are among them
	local WORN = { "ArmourOnHelmet", "ArmourOnBody Armour", "ArmourOnGloves", "ArmourOnBoots", "ArmourOnWeapon 2" }
	local WORNEV = { "EvasionOnHelmet", "EvasionOnBody Armour", "EvasionOnGloves", "EvasionOnBoots", "EvasionOnWeapon 2" }
	ours("^grants (%d+)%% of this item's armour to allies in your presence$", function(num) return { allies(mod("Armour", "BASE", 1, pct("ArmourOnBody Armour", num, "parent"))) } end)      -- The Brass Dome
	ours("^allies in your presence gain (%d+)%% of the total armour on your equipped armour items$", function(num) return { allies(mod("Armour", "BASE", 1, { type = "PercentStat", statList = WORN, percent = num, actor = "parent" })) } end)      -- The Fallen Formation
	ours("^allies in your presence gain (%d+)%% of the total evasion on your equipped armour items$", function(num) return { allies(mod("Evasion", "BASE", 1, { type = "PercentStat", statList = WORNEV, percent = num, actor = "parent" })) } end)
	ours("^allies in your presence regenerate (%d+)%% of their maximum life per second$", function(num) return { allies(mod("LifeRegenPercent", "BASE", num)) } end)      -- Sacred Flame
	ours("^allies in your presence regenerate life equal to (%d+)%% of your maximum life per second$", function(num) return { allies(mod("LifeRegen", "BASE", 1, pct("Life", num, "parent"))) } end)
	ours("^(%d+)%% of your base life regeneration is granted to allies in your presence$", function(num) return { allies(mod("LifeRegen", "BASE", 1, pct("OurBaseLifeRegen", num, "parent"))) } end)      -- the Guiding Palms
	ours("^leeching life from your hits causes allies in your presence to also leech the same amount of life$", { flag("OurLeechShared") })      -- Corona of the Red Sun (tools/eng_hooks_gear.py)
	ours("^minions leech (%d+)%% of physical attack damage as life$", function(num) return { minions(mod("PhysicalDamageLifeLeech", "BASE", num, nil, ATTACK)) } end)
	ours("^minions leeching life from their hits also causes you to leech (%d+)%% of that much life$", function(num) return { mod("OurMinionLeechShare", "BASE", num) } end)
	ours("^all damage dealt by minions contributes to freeze buildup$", function()                                                                                  -- Death's Hand
		local out = {}
		for _, t in ipairs(TYPES) do if t ~= "Cold" then out[#out + 1] = minions(flag(t .. "CanFreeze")) end end
		return out
	end)
	ours("^gain unholy might for %d+ seconds when your minions revive$", { flag("Condition:UnholyMight", when("OurMinionsRevived")) })                              -- Death's Hand
	ours("^your minions gain unholy might for %d+ seconds when they revive$", { minions(flag("Condition:UnholyMight"), when("OurMinionsRevived")) })
	ours("^undead minions deal (%d+)%% less damage per (%d+)%% of maximum life they have missing$", function(num, _, div) return { minions(mod("Damage", "MORE", -num, { type = "Multiplier", var = "OurUndeadMissingLife", div = tonumber(div), actor = "parent" }), kind("CreatesUndeadMinion")) } end)      -- Umbilicus Immortalis
	ours("^companions in your presence gain %d+ rage on hit$", gives("CompanionRage", "multiplierOurCompanionRage"))      -- Idol of Silk
	-- "Rallies for 12% of Weapon Damage" (keyword help): Allies in your Presence gain Added Attack Damage equal to that much of it
	ours("^rallies for (%d+)%% of weapon damage$", function(num) return { allies(flag("GainMainHandDmgFromParent")), mod("Multiplier:MainHandDamageToAllies", "BASE", num) } end)

	---------------------------------------------------------------- what your Hits do: weapons
	-- a line that puts you or the enemy in a state the calculator already asks about: that setting is offered for it, and it holds the numbers
	local function brings(...)
		local out = {}
		for _, var in ipairs({ ... }) do
			out[#out + 1] = flag("OurBrings:" .. var)
			if var == "multiplierSoulEater" then out[#out + 1] = flag("Condition:CanHaveSoulEater") end      -- (the Souls count for nothing without it)
		end
		return out
	end
	local function through(settings, list) for _, p in ipairs(list) do ours(p, brings(unpack(settings))) end end
	-- (the chance has its row on the page beside the setting)
	local function chance(p, name, var) ours(p, function(num) return { mod(name, "BASE", num), flag("OurBrings:" .. var) } end) end
	chance("^(%d+)%% chance to maim on hit$", "MaimChance", "conditionEnemyMaimed")
	chance("^(%d+)%% chance to daze on hit$", "DazeChance", "conditionEnemyDazed")
	through({ "conditionEnemyMaimed" }, { "^attacks have %d+%% chance to maim on hit$", "^maim on critical hit$", "^maims on hit$", "^attacks maim on critical hit$" })
	through({ "conditionEnemyDazed" }, { "^dazes on hit$", "^hits daze enemies that are on full life$", "^enemies you hinder are dazed$" })
	through({ "conditionEnemyIntimidated" }, { "^%d+%% chance to intimidate enemies for %d+ seconds on hit$", "^intimidate enemies on block for %d+ seconds$", "^intimidate enemies when they hit you$", "^intimidate enemies in your presence on kill$" })
	through({ "conditionEnemyBlinded" }, { "^blind targets when you poison them$" })
	through({ "conditionEnemyCrushed" }, { "^enemies you heavy stun are permanently crushed$" })
	through({ "conditionEnemyFrozen" }, { "^freezes targets with opening blows, no more than once per enemy$" })
	through({ "conditionEnemyHeavyStunned" }, { "^heavy stuns targets with opening blows$" })
	through({ "conditionBleedAggravated" }, { "^%(?%d+%)?%% chance to aggravate bleeding on hit$", "^%d+%% chance to aggravate bleeding on targets you critically hit with attacks$", "^aggravate bleeding on targets you critically hit with attacks$", "^aggravate bleeding on targets you freeze$", "^aggravate bleeding on enemies when they enter your presence$" })
	through({ "buffOnslaught" }, { "^gain onslaught for %d+ seconds when your marks activate$" })
	through({ "multiplierTailwind" }, { "^gain tailwind on critical hit, no more than once per second$", "^gain %d+ tailwind after expending a total of %d+ combo$", "^gain %d+ tailwind when you enter stealth$" })
	through({ "multiplierSoulEater" }, { "^eat a soul when you hit an enemy with an open weakness$" })
	through({ "usePowerCharges" }, { "^%d+%% chance to gain a power charge on critical hit$", "^%d+%% chance to gain a power charge on hit$", "^gain a power charge every %d+ seconds while sprinting$", "^grants a power charge on use$", "^%d+%% chance when you gain a power charge to gain an additional power charge$" })
	through({ "useFrenzyCharges" }, { "^%d+%% chance to gain a frenzy charge when you consume a corpse$", "^gain %d+ frenzy charge every %d+ seconds? while at maximum sacrificial flame$", "^grants a frenzy charge on use$", "^%d+%% chance when you gain a frenzy charge to gain an additional frenzy charge$" })
	through({ "useEnduranceCharges" }, { "^gain %d+ endurance charge on reaching low life, only once every %d+ seconds$", "^%d+%% chance when you gain an endurance charge to gain an additional endurance charge$" })
	through({ "usePowerCharges", "useFrenzyCharges", "useEnduranceCharges" }, { "^gain a random charge on reaching maximum rage, no more than once every %d+ seconds$", "^%d+%% chance to gain a charge when you kill an enemy$", "^gain an additional charge when you gain a charge$", "^%d+%% chance when you gain a charge to gain an additional charge$", "^share charges with allies in your presence$" })
	through({ "minionsUsePowerCharges", "minionsUseFrenzyCharges", "minionsUseEnduranceCharges" }, { "^allies in your presence share charges with you$" })
	ours("^if you would gain an? (%a+) charge, allies in your presence gain that charge instead$", function(_, c) return { flag("OurBrings:minionsUse" .. cap(c) .. "Charges"), mod(cap(c) .. "ChargesMax", "OVERRIDE", 0) } end)
	for _, p in ipairs({ "^gain %d+ rage when critically hit by an enemy$", "^gain %d+ rage when hit by an enemy during effect$", "^gain %d+ rage per second while sprinting$", "^gain %d+ rage when any life flask effect ends if you have at least %d+ strength$", "^warcries grant %d+ rage per %d+ power of enemies in range$" }) do ours(p, { flag("Condition:CanGainRage") }) end
	through({ "conditionShocked" }, { "^shocks you when you reach maximum power charges$" })
	through({ "conditionBleeding" }, { "^%d+%% chance to be inflicted with bleeding when hit$" })
	through({ "conditionPoisoned" }, { "^%+%d+%% chance to be poisoned$" })
	through({ "parryActive" }, { "^engage applies parried on hit while in off%-hand$" })

	-- Armour Break: what a Hit breaks, and the enemy's Broken Armour is asked
	local broken = flag("Condition:CanArmourBreak", { type = "GlobalEffect", effectType = "Buff", effectName = "ArmourBreak" })
	ours("^breaks (%d+) armour on hit$", function(num) return { mod("OurHandArmourBreak", "BASE", num, nil, ATTACK, 0, inHand), broken } end)      -- (of that weapon: with two of them each Hit is by one)
	ours("^critical hits break (%d+) armour$", function(num) return { mod("OurCritArmourBreak", "BASE", num), broken } end)
	ours("^ambushing hits with this weapon break (%d+) armour$", function(num) return { mod("OurHandArmourBreak", "BASE", num, nil, ATTACK, 0, inHand, when("Ambushing")), broken } end)
	ours("^attacks break armour equal to (%d+)%% of maximum runic ward$", function(num) return { mod("ArmourBreakPerHit", "BASE", 1, nil, ATTACK, 0, pct("Ward", num)), broken } end)
	ours("^breaks armour equal to (%d+)%% of damage from hits with this weapon$", function(num) return { mod("OurArmourBreakOfHit", "BASE", num, nil, ATTACK, 0, inHand), broken } end)

	-- Boosts, one use at a time (the setting is in config.lua). A boosted Strike "summons two ancestral spirits that Echo the Strike": nothing in the
	-- game's text says they hit the same enemy, so only what depends on being boosted or Empowered moves for Strikes
	local STRIKE, SLAM = kind("Strike"), kind("Slam")
	local boosted = when("OurAncestralUse")
	local function boostPart(var) return { type = "Multiplier", var = var, div = 100, ourExact = true } end      -- (how much of your use is Boosted: tools/eng_patch.py)
	local NOTSTRIKE, NOTBELL = { type = "SkillType", skillType = SkillType.Strike, neg = true }, { type = "SkillType", skillType = SkillType.IsTempestBell, neg = true }      -- (the Bell "Can be Ancestrally Boosted as though a Strike")
	local function ancestral(flags, ...)
		return { mod("Condition:OurItemBoosted", "FLAG", true, nil, flags, 0, boosted, ...), flag("OurOnce:AncestralBoost"), flag("OurBrings:conditionOurAncestralUse") }
	end
	local itemBoosted = when("OurItemBoosted")      -- (one Boost, however many lines give it)
	ourOnce.AncestralBoost = { mod("Damage", "MORE", 30, NOTSTRIKE, NOTBELL, itemBoosted, boostPart("OurBoostOwn")), mod("AreaOfEffect", "INC", 25, NOTSTRIKE, NOTBELL, itemBoosted, boostPart("OurBoostRest")),
		flag("Condition:AncestrallyBoosted", itemBoosted), flag("Condition:Empowered", itemBoosted) }
	ours("^strikes are ancestrally boosted, no more than once every %d+ seconds$", function() return ancestral(ATTACK, STRIKE) end)
	ours("^strike skills which create bells are ancestrally boosted$", function() return ancestral(ATTACK, kind("IsTempestBell")) end)
	ours("^every second slam skill you use while shapeshifted is ancestrally boosted$", function() return ancestral(ATTACK, SLAM, when("Shapeshifted")) end)
	ours("^every second strike skill you use while shapeshifted is ancestrally boosted$", function() return ancestral(ATTACK, STRIKE, when("Shapeshifted")) end)
	ours("^buried blades are ancestrally boosted$", function() return ancestral(ATTACK, kind("BuriedBlade")) end)
	ours("^the next %d+ fire spells you cast after gaining a fire infusion are ancestrally boosted$", function() return ancestral(SPELL, kind("Fire")) end)
	ours("^ancestral boost has (%d+)%% increased effect on your skills per summoned spirit of ngamahu$", function(num)      -- 1.3 x (1 + n x 0.3 x effect / 1.3) = 1 + 0.3 x (1 + n x effect)
		local boost, n = when("AncestrallyBoosted"), of("OurSpiritsOfNgamahu")
		return { mod("Damage", "MORE", 0.3 * num / 1.3, NOTSTRIKE, NOTBELL, boost, n, boostPart("OurBoostWeight")), mod("AreaOfEffect", "INC", 0.25 * num, NOTSTRIKE, NOTBELL, boost, n, boostPart("OurBoostShare")), flag("OurBrings:conditionOurAncestralUse") }
	end)
	-- Holyflame and Lunaris Boosts (keyword help)
	once("Holyflame", "conditionOurHolyflame", { "^your strikes are holyflame boosted once every %d+ seconds$" }, { mod("PhysicalDamageConvertToFire", "BASE", 100, nil, ATTACK, 0, STRIKE, when("OurHolyflame")), onEnemy(mod("DamageTaken", "INC", 20, { type = "Condition", var = "Ignited" }), when("OurHolyflame")), mod("Condition:Empowered", "FLAG", true, nil, ATTACK, 0, STRIKE, when("OurHolyflame")) })
	once("Lunaris", nil, { "^ambushing strikes are lunaris boosted$" }, { mod("PhysicalDamageConvertToCold", "BASE", 100, nil, ATTACK, 0, STRIKE, when("Ambushing")), mod("EnemyFreezeBuildup", "INC", 100, nil, ATTACK, 0, STRIKE, when("Ambushing")), mod("Condition:Empowered", "FLAG", true, nil, ATTACK, 0, STRIKE, when("Ambushing")) })

	-- Bows and crossbows
	ours("^bow rain skills fire (%d+)%% increased number of projectiles$", function(num) return { mod("ProjectileCount", "MORE", num, kind("Rain"), kind("Bow")) } end)
	ours("^rain skills fire an additional projectile$", { mod("ProjectileCount", "BASE", 1, kind("Rain")) })
	ours("^ammunition skills load (%d+)%% increased number of bolts$", function(num) return { mod("OurBolts", "INC", num) } end)
	ours("^sacrifice (%d+) life to not consume the last bolt when firing$", function(num) return { mod("ChanceToNotConsumeAmmo", "BASE", 100, when("OurLastBolt")), mod("OurLifePerUse", "BASE", num, when("OurLastBolt"), kind("CrossbowSkill")) } end)      -- The Last Lament
	ours("^%d+%% chance when you reload an empty clip for that crossbow skill to not expend ammunition for %d+ seconds$", { mod("ChanceToNotConsumeAmmo", "BASE", 100, when("OurFreeAmmo")) })      -- Belmund's Bandolier
	ours("^%d+%% chance to load a bolt into all crossbow skills on kill$", { mod("OurBoltsASecond", "BASE", 1, of("OurBoltsLoaded")) })
	ours("^inactive ammunition skills overload a bolt every second$", { mod("OurBoltsOver", "BASE", 1, of("OurSecondsInactive")) })                                -- Penance: more bolts than the clip holds, for a skill you come back to
	ours("^gain %d+ explosive rhythm every %d+ times? you use a grenade skill$", { mod("CooldownRecovery", "INC", 10, kind("Grenade"), of("OurExplosiveRhythm", 10)) })      -- Redemption
	ours("^remove all explosive rhythm on reaching %d+ to gain explosive fervour for %d+ seconds$", { mod("Speed", "INC", 15, nil, ATTACK, 0, of("OurExplosiveFervour")),
		mod("ProjectileCount", "BASE", 1, kind("Grenade"), { type = "MultiplierThreshold", var = "OurExplosiveFervour", threshold = 1 }), mod("CooldownChanceNotConsume", "BASE", 1, kind("Grenade"), { type = "MultiplierThreshold", var = "OurExplosiveFervour", threshold = 1 }) })
	ours("^aimed shot$", { mod("CritChance", "INC", 100, nil, bor(ATTACK, PROJ), 0, inHand, { type = "DistanceRamp", ramp = { { 35, 0 }, { 70, 1 } } }) })
	ours("^bow attacks sacrifice a random reviving minion to fire (%d+) additional arrows$", function(num) return { mod("ProjectileCount", "BASE", num, nil, bor(ATTACK, ModFlag.Bow), 0, when("OurMinionSacrificed")) } end)
	ours("^bow attacks that sacrifice a minion are pinning$", { flag("OurBrings:conditionEnemyPinned") })
	ours("^(%d+)%% chance to double projectiles of merging skills$", function(num) return { mod("ProjectileCount", "MORE", num, kind("Merging")) } end)      -- (keyword help: their fragments can hit the same target and combine)
	ours("^projectile attacks with this weapon advance death's chords$", {      -- Death's Harp: each of the seven shots in turn, so the average of seven
		mod("BleedChance", "BASE", 200 / 7, nil, bor(ATTACK, PROJ), 0, inHand), mod("OurImpales", "BASE", 2 / 7, nil, bor(ATTACK, PROJ), 0, inHand), mod("OurAlwaysCrit", "BASE", 200 / 7, nil, bor(ATTACK, PROJ), 0, inHand),
		mod("DamageLifeLeech", "BASE", 200 / 7, nil, bor(ATTACK, PROJ), 0, inHand) })

	-- Daggers and Impales
	ours("^extracts an additional impale on hit$", { mod("OurExtraExtract", "BASE", 1, nil, ATTACK, 0, inHand) })
	ours("^impaling hits with this weapon impale %+(%d+) times?$", function(num) return { mod("OurImpalesMore", "BASE", num, nil, ATTACK, 0, inHand) } end)
	ours("^impales inflicted with this weapon are electrified$", { flag("OurElectrifiedImpales", nil, ATTACK, 0, inHand) })
	ours("^damage of ambushing hits with this weapon is lucky$", { mod("LuckyHitsChance", "BASE", 100, nil, ATTACK, 0, inHand, when("Ambushing")) })
	ours("^ambushing hits with this weapon inflict corrupted blood on hit equal to (%d+)%% of damage dealt$", function(num) return { mod("OurCorruptedOnHit", "BASE", num, nil, ATTACK, 0, inHand, when("Ambushing")) } end)
	ours("^poison inflicted with this weapon is necrotic$", { flag("OurNecroticFrom", nil, ATTACK, 0, inHand) })
	ours("^(%d+)%% chance for spell damage with critical hits to be lucky$", function(num) return { mod("OurCritLuckyChance", "BASE", num, nil, SPELL) } end)      -- Seed of Cataclysm

	-- Swords, spears, staves, talismans
	ours("^gain finality for [%d%.]+ seconds per combo expended when using skills$", { mod("CritChance", "INC", 100, nil, ATTACK, 0, kind("PerformsFinalStrike"), when("OurFinality")) })      -- Duality
	ours("^(%d+)%% increased broken stance magnitude$", function(num) return { mod("OurBrokenStanceMagnitude", "INC", num), flag("OurBreaksStance", when("OurBrokenStance")) } end)
	ours("^hits from your sand disks inflict (%d+) wind blade$", { flag("OurWindBladesAsked"), flag("OurBrings:multiplierOurWindBlades") })
	ours("^hits which inflict wind blades on unique targets inflict %+(%d+) wind blade$", { flag("OurWindBladesAsked"), flag("OurBrings:multiplierOurWindBlades") })
	ours("^culling strike against unique enemies$", { mod("CanCull", "FLAG", 1, { type = "ActorCondition", actor = "enemy", var = "Unique" }, { type = "GlobalEffect", effectType = "Global", unscalable = true }) })
	ours("^attacks that consume blood%-soaked deal (%d+) to (%d+) added physical damage per (%d+) blood loss on you$", function(_, a, b, div)      -- Hiltless
		local per = { type = "Multiplier", var = "OurBloodLoss", div = tonumber(div) }
		return { mod("PhysicalMin", "BASE", tonumber(a), nil, ATTACK, 0, per), mod("PhysicalMax", "BASE", tonumber(b), nil, ATTACK, 0, per) }
	end)
	ours("^take (%d+) chaos damage per second per entropic wasting while not on low life$", function(num) return { mod("ChaosDegen", "BASE", num, of("OurEntropicWasting"), whenNot("LowLife")) } end)      -- Makoto
	ours("^you count as on low life if you reached low life in the past %d+ seconds$", { flag("Condition:LowLife", when("OurReachedLowLife")) })                      -- Redbeak
	ours("^snares targets hit$", { flag("OurOnce:Snared"), flag("OurBrings:conditionOurSnared"), flag("OurBrings:conditionEnemyMaimed") })
	ourOnce.Snared = { onEnemy(mod("DamageTaken", "INC", 20, nil, MELEE), when("OurSnared")) }
	ours("^skills which leap into the air grant agility when you land$", brings("conditionSprinting"))
	ours("^your skills treat electrocuted targets as though also frozen$", { onEnemy(flag("Condition:Frozen", when("Electrocuted"))) })                                -- Zalatl's Ire
	ours("^(%d+)%% of damage with werewolf and ice fragment skills converted to lightning damage$", function(num)
		local out = {}
		for _, t in ipairs({ "Physical", "Cold", "Fire", "Chaos" }) do
			out[#out + 1] = mod(t .. "DamageConvertToLightning", "BASE", num, kind("Wolf"))
			out[#out + 1] = mod(t .. "DamageConvertToLightning", "BASE", num, { type = "SkillName", skillNameList = { "Ice Fragments", "Ice Shards", "Frozen Fragments" } }, { type = "SkillType", skillType = SkillType.Wolf, neg = true })
		end
		return out
	end)
	ours("^energy generation is doubled$", { mod("EnergyGenerated", "MORE", 100) })
	ours("^skills which empower an attack have (%d+)%% chance to not count that attack$", function(num) return { mod("ExtraEmpoweredAttacks", "MORE", 100 / (1 - math.min(num, 99) / 100) - 100) } end)
	ours("^(%d+) to (%d+) added physical thorns damage per runic plate$", function(_, a, b) return { mod("PhysicalMin", "BASE", tonumber(a), nil, ModFlag.Thorns, 0, of("OurRunicPlates")), mod("PhysicalMax", "BASE", tonumber(b), nil, ModFlag.Thorns, 0, of("OurRunicPlates")) } end)
	ours("^repeatable attacks with this bow repeat %+(%d+) times? if no enemies are in your presence$", function(num) return { mod("RepeatCount", "BASE", num, nil, ATTACK, 0, when("OurNoneNear")) } end)
	ours("^skills have (%d+)%% chance to not expend their cooldowns when used$", function(num) return { mod("CooldownChanceNotConsume", "BASE", num / 100, kind("Cooldown")) } end)
	ours("^(%d+)%% chance for recouped life or mana to have (%d+)%% increased recoup speed$", function(num, _, inc) return { mod("OurRecoupSpeedChance", "BASE", num), mod("OurRecoupSpeedThen", "BASE", tonumber(inc)) } end)
	ours("^thorns damage is lucky against targets with fully broken armour$", { mod("LuckyHitsChance", "BASE", 100, nil, ModFlag.Thorns, 0, foe("ArmourFullyBroken")) })
	ours("^thorns can retaliate against all hits$", brings("multiplierOurThornsASecond"))
	ours("^(%d+)%% chance to deal your thorns damage to enemies you hit with melee attacks$", function(num) return { mod("OurThornsOnHit", "BASE", num) } end)
	ours("^(%d+)%% of melee physical damage taken reflected to attacker$", function(num) return { mod("OurReflectMelee", "BASE", num) } end)
	ours("^parried enemies take more spell damage instead of more attack damage$", { flag("OurParriedSpells"), flag("OurBrings:parryActive") })                                                       -- Nocturne
	ours("^gain maximum runic ward equal to (%d+)%% of this weapon's maximum damage$", function(num) return { mod("OurWardOfWeapon", "BASE", num) } end)
	ours("^hits that freeze targets always inflict bleeding$", { mod("BleedChance", "BASE", 100, foe("Frozen")) })                                                      -- Nighthowl
	-- Cadiro's Gambit: one of six arrows each time, so a sixth of what each does (keyword help): Diamond's Critical Hit Chance is Lucky and its
	-- Critical Damage Bonus 60% increased, Blunt has 600% increased Stun Buildup, Crescendo Chains 6 times
	ours("^each arrow fired is a crescendo, splinter, reversing, diamond, covetous, or blunt arrow$", { mod("OurCritLuckyShare", "BASE", 100 / 6, nil, bor(ATTACK, ModFlag.Bow)), mod("CritMultiplier", "INC", 10, nil, bor(ATTACK, ModFlag.Bow)),
		mod("EnemyHeavyStunBuildup", "INC", 100, nil, bor(ATTACK, ModFlag.Bow)), mod("ChainCountMax", "BASE", 1, nil, bor(ATTACK, ModFlag.Bow)) })

	---------------------------------------------------------------- armour, jewellery, runes
	ours("^gain %d+ runefather's boast per power of targets affected by runefather's challenge you kill$", { mod("Armour", "BASE", 1, of("OurRunefathersBoast", 10000)), mod("Evasion", "BASE", 1, of("OurRunefathersBoast", 10000)), mod("StunThreshold", "BASE", 1, of("OurRunefathersBoast", 10000)) })
	ours("^gain redblade ferocity for %d+ seconds when your warcry counts at least %d+ power$", { mod("OurAlwaysCrit", "BASE", 100, kind("ShieldSkill"), when("OurRedblade")) })
	ours("^enemies in your presence have double power$", { mod("WarcryPower", "INC", 100) })
	ours("^enemies in your presence count as having double power$", { mod("WarcryPower", "INC", 100) })
	ours("^targets affected by abyssal wasting in your presence have double power$", { flag("OurWastedPower") })
	ours("^unblockable$", { mod("reduceEnemyBlock", "BASE", 100, nil, ATTACK, 0, inHand) })      -- (Stone Flail; "Enemy Block Chance" is a setting)
	ours("^enemies in your presence have additional power equal to their gruelling madness$", { mod("WarcryPower", "BASE", 1, of("OurMadnessOnEnemy", 10)) })
	ours("^gain %d+ daresso's dance whenever you consume a frenzy charge$", { mod("DeflectionRating", "BASE", 0.1, { type = "PerStat", stat = "Evasion" }, of("OurDaressosDance", 10)), mod("Speed", "INC", 2, of("OurDaressosDance", 10)) })
	-- Fragile Regrowth (keyword help): when Hit, 10% of maximum Life and Mana for each stack over 4 seconds. One comes each second, so that is what comes back each second as long as something Hits you every 10 seconds
	ours("^gain %d+ fragile regrowth each second$", { mod("LifeRecovery", "BASE", 1, pct("Life", 10), when("OurHitOften")), mod("ManaRecovery", "BASE", 1, pct("Mana", 10), when("OurHitOften")), flag("OurBrings:multiplierFragileRegrowth") })
	once("Leviathan", "multiplierLeviathanScale", { "^gain %d+ leviathan scales for each endurance charge you consume$", "^gain %d+ leviathan scale every %d+ seconds$" },
		{ mod("Armour", "MORE", 4, { type = "Multiplier", var = "LeviathanScale", limit = 10 }), mod("ArmourAppliesToLightningDamageTaken", "BASE", 25, { type = "Multiplier", var = "LeviathanScale", limit = 10 }) })      -- (keyword help)
	ours("^gain %d+ runic binding on hit with spells, no more than once every [%d%.]+ seconds$", { mod("Damage", "INC", -10, nil, SPELL, 0, of("OurRunicBinding", 10)), mod("CostEfficiency", "INC", -2, of("OurRunicBinding", 10)) })
	ours("^lose all runic bindings when you shapeshift to gain that much unbound potential$", { mod("Damage", "INC", 20, of("OurUnboundPotential", 10)), mod("Armour", "INC", 10, of("OurUnboundPotential", 10)), mod("EnergyShield", "INC", 10, of("OurUnboundPotential", 10)) })
	ours("^gain overencumbrance for %d+ seconds when you dodge roll$", { mod("ActionSpeed", "INC", -10, of("OurOverencumbrance")) })
	ours("^gain %d+ fear incarnate when you cull a target$", { mod("CullPercent", "INC", 10, of("OurFearIncarnate", 20)) })
	ours("^your critical hit chance cannot be rerolled$", { flag("OurNoReroll") })
	ours("^you have divine strikes while your armour is fully broken$", { flag("OurOnce:DivineStrikes", when("OurOwnArmourBroken")), flag("OurBrings:conditionOurOwnArmourBroken") })
	ours("^gain %d+ magic barrier when you inflict parried$", { flag("OurDeflectAll", when("OurMagicBarrier")) })
	ours("^(%d+)%% increased bonuses gained from shapeshifting forms$", function(num) return { mod("OurFormBonus", "INC", num) } end)
	ours("^spells you cast remove %d+%% of your maximum life from a nearby minion to deal (%d+)%% more damage$", function(num) return { mod("Damage", "MORE", num, nil, SPELL, 0, when("OurMinionDrained")) } end)      -- Grasp of Undeath
	ours("^that spell deals (%d+)%% more chaos damage over time per flask charge removed this way$", function(num) return { mod("ChaosDamage", "MORE", num, nil, bor(SPELL, ModFlag.Dot), 0, of("OurFlaskChargesTaken")) } end)      -- Vile Communion
	ours("^consume all power charges every (%d+) seconds to cause mana flasks to gain (%d+) flask charges per power charge consumed$", function(sec, _, n) return { mod("ManaFlaskChargesGenerated", "BASE", tonumber(n) / sec, { type = "Multiplier", var = "PowerCharge" }) } end)
	ours("^gain (%d+) (%a+) flask charges when you consume a corpse$", function(num, _, f) return { mod(cap(f) .. "FlaskChargesGenerated", "BASE", num, of("OurCorpsesASecond")) } end)      -- Briskwrap
	ours("^consume a corpse in your presence every (%d+) seconds$", function(sec) return { mod("Multiplier:OurCorpsesASecond", "BASE", 1 / sec, { type = "MultiplierThreshold", var = "NearbyCorpse", threshold = 1 }) } end)
	ours("^%-?([%d%.]+) seconds to minion revival timer when you cast bunkerbuster$", function(num) return { mod("MinionRevivalSpeed", "INC", num * 100, of("OurBunkerbusters")) } end)      -- Siegebreaker
	ours("^excess life recovery from leech is applied to energy shield$", { flag("OurLeechToShield", when("FullLife")) })                                                                       -- Soul Tether
	ours("^lose all rage when you use a warcry to empower %d+ additional attack per (%d+) rage lost$", function(_, div) return { mod("ExtraEmpoweredAttacks", "BASE", 1, { type = "Multiplier", var = "OurRageNow", div = tonumber(div) }) } end)      -- Dreadroar (OurRageNow: the calculator counts Rage after it has counted the Warcries)
	ours("^recover (%d+)%% of maximum life per maximum rage over %d+ seconds when you warcry while at maximum rage$", function(num) return { mod("LifeRecovery", "BASE", num / 100, { type = "PerStat", stat = "Life" }, { type = "PerStat", stat = "MaximumRage" }, of("OurWarcriesAtRage")) } end)
	ours("^take (%d+) fire damage when you ignite an enemy$", function(num) return { mod("OurFirePerIgnite", "BASE", num, when("OurIgnitesThem")) } end)                                      -- Fireflower
	ours("^mana recovery other than regeneration cannot recover mana$", { flag("OurManaOnlyRegen") })                                                                                             -- Indigon
	through({ "conditionLowLife" }, { "^life recovery other than flasks cannot recover life to above low life$" })
	ours("^take physical damage equal to (%d+)%% of your maximum life plus maximum energy shield when you raise a zombie$", function(num) return { mod("OurDamagePerZombie", "BASE", num, { type = "SkillName", skillName = "Raise Zombie", includeTransfigured = true }) } end)
	ours("^raised zombies are always empowered$", { mod("Multiplier:OurZombieShare", "BASE", 100) })
	-- Reins of the Lord, Petrified Blood (keyword help)
	ours("^when corrupted blood reaches half your maximum life, remove it to gain petrified blood$", { mod("Armour", "BASE", 1, { type = "PerStat", stat = "LifeUnreserved" }, when("OurPetrified")), mod("LifeLossPrevented", "BASE", 20, when("OurPetrified")) })
	ours("^(%d+)%% reduced additional life loss from corrupted blood$", function(num) return { mod("OurLifeLossAgain", "INC", -num) } end)
	-- Immaculate Adherence
	ours("^convert (%d+)%% of maximum energy shield to maximum divinity$", function(num) return { mod("OurShieldToDivinity", "BASE", num) } end)
	ours("^(%d+)%% (%a+) maximum divinity$", function(num, _, way) return { mod("OurDivinity", "INC", way == "reduced" and -num or num) } end)
	ours("^(%d+)%% reduced maximum divinity per corrupted item equipped$", function(num) return { mod("OurDivinity", "INC", -num, { type = "Multiplier", var = "CorruptedItem" }) } end)
	ours("^skills cost divinity instead of mana or life$", { flag("OurCostsDivinity") })
	-- what goes off by itself: damage beside your Skills (CalcOffence: tools/eng_hooks_gear.py)
	ours("^inflict corrupted blood equal to (%d+)%% of your maximum life when you block$", function(num) return { mod("OurBloodASecond", "BASE", num / 100, { type = "PerStat", stat = "Life" }, of("OurBlocks")) } end)      -- Bloodbarrier
	ours("^deal physical damage equal to (%d+)%% of target's corrupted blood when inflicting parried$", function(num) return { mod("OurParriesBlood", "BASE", num / 100, of("OurBloodOnEnemy")) } end)
	ours("^blocking damage poisons the enemy as though dealing (%d+) base chaos damage$", function(num) return { mod("OurBlockPoison", "BASE", num, of("OurBlocks")) } end)                     -- Lycosidae
	ours("^drop blood ground while moving, dealing (%d+)%% of your maximum life per second as physical damage$", function(num) return { mod("OurGroundDamage", "BASE", num / 100, { type = "PerStat", stat = "Life" }, when("OurOnBloodGround")) } end)
	ours("^your totems ignite enemies within a radius of %d+ metres as though dealing base fire damage equal to (%d+)%% of their maximum life$", function(num) return { mod("OurTotemIgnite", "BASE", num) } end)      -- Torchoak Step
	ours("^totems gain fire thorns damage equal to (%d+)%% of their maximum life$", function(num) return { mod("OurTotemThorns", "BASE", num) } end)
	ours("^minions explode on death, dealing (%d+)%% of their maximum life as physical damage to enemies within %d+ metres$", function(num) return { minions(mod("OurExplodes", "BASE", num)) } end)
	-- Glory: how soon a Skill that needs it can be used again
	local function glory(value, ...) return { mod("OurGloryASecond", "BASE", value, ...) } end
	ours("^skills which require glory generate (%d+) glory every (%d+) seconds$", function(num, _, sec) return glory(num / tonumber(sec)) end)                                                      -- Fury of the King
	ours("^skills which require glory generate (%d+) glory every second if you have used a life flask recently$", function(num) return glory(num, when("OurLifeFlaskRecently")) end)
	for _, p in ipairs({ "^skills generate (%d+) glory when you warcry$", "^generate (%d+) glory when hit by an enemy$", "^generate (%d+) glory when you kill an enemy$" }) do ours(p, function(num) return glory(num, of("OurGloryEvents")) end) end
	ours("^(%d+)%% increased glory generation$", function(num) return { mod("OurGloryRate", "INC", num) } end)
	ours("^(%d+)%% increased glory generation for banner skills$", function(num) return { mod("OurGloryRate", "INC", num, kind("Banner")) } end)
	ours("^a random skill that requires glory generates (%d+)%% of its maximum glory when your marks activate$", function(num) return { mod("OurGloryShareASecond", "BASE", num, of("OurGloryEvents")) } end)
	ours("^gain %d+ druidic prowess when you heavy stun a rare or unique enemy$", { mod("Speed", "INC", 10, of("OurDruidicProwess", 3)) })
	through({ "multiplierCombo" }, { "^%d+%% chance to build an additional combo on hit$" })
	through({ "conditionOurJaggedGround" }, { "^%d+%% chance for slam skills to create jagged ground$", "^aftershocks of slam skills have %d+%% chance to create jagged ground$" })
	through({ "conditionOurOvergrown" }, { "^after spending %d+ mana your next plant skill will be overgrown$", "^plants have a %d+%% chance to immediately overgrow when they enter your presence for the first time$" })
	through({ "conditionEnemyOnShockedGround" }, { "^drop shocked ground while moving, lasting %d+ seconds$" })
	through({ "multiplierOurCursesOnYou" }, { "^inflicts a random curse on you when your totems die, ignoring curse limit$", "^curses you inflict are reflected back to you$" })
	through({ "conditionChilled" }, { "^all damage taken from hits contributes to magnitude of chill inflicted on you$", "^all damage taken from hits while %a+ contributes to magnitude of chill on you$" })
	-- "Damaging Ailments inflicted on Haunted enemies deal 10% more damage over time" (keyword help): it only counted with the line about Shades (rules.lua)
	once("Haunted", "conditionOurHaunted", { "^the bodach haunts your presence$", "^inflict haunted for %d+ seconds on blinding an enemy$", "^enemies within %d+ metres of your shades are haunted$" },
		{ mod("AilmentMagnitude", "MORE", 10, nil, 0, bor(KeywordFlag.Bleed, KeywordFlag.Poison, KeywordFlag.Ignite), foe("OurHaunted")) })
	ours("^sand disks have (%d+)%% increased area of effect$", function(num) return { mod("AreaOfEffect", "INC", num, kind("CreatesSandDisk")) } end)
	ours("^parried debuff lasts for an additional %+?(%d+) seconds?$", function(num) return { mod("OurParriedSeconds", "BASE", num) } end)
	ours("^parried debuff lasts an additional %+?(%d+) seconds?$", function(num) return { mod("OurParriedSeconds", "BASE", num) } end)
	ours("^projectiles pierce all ignited enemies$", { flag("PierceAllTargets", nil, PROJ, 0, foe("Ignited")) })

	-- on Kill, and other lines that have a number after all (27 Dec 2026)
	local read = flag("OurHasNumber")      -- (what the line gives is on the list of what the calculator counts nowhere; the page shows it)
	ours("^recover (%d+) mana when you kill an enemy with a critical hit$", function(num) return { mod("OurManaOnCritKill", "BASE", num) } end)      -- Seske's Spoon: as often as it is a Critical Hit
	ours("^recover (%d+)%% of maximum life on killing an? (%a+) enemy$", function(num, _, state) return { mod("LifeOnKill", "BASE", 1, pct("Life", num), foe(cap(state))) } end)
	ours("^recover (%d+)%% of maximum life per poison affecting enemies you kill$", function(num) return { mod("LifeOnKill", "BASE", 1, pct("Life", num), { type = "Multiplier", var = "PoisonStacks", actor = "enemy" }) } end)
	ours("^recover (%d+)%% of your maximum life when an enemy dies in your presence$", function(num) return { mod("LifeOnKill", "BASE", 1, pct("Life", num)) } end)
	ours("^recover (%d+)%% of your maximum mana when an enemy dies in your presence$", function(num) return { mod("ManaOnKill", "BASE", 1, pct("Mana", num)) } end)
	ours("^on%-kill effects happen twice$", { flag("OurOnKillTwice") })                                                                                              -- Killjoy
	ours("^you can apply %+(%d+) maximum impales on targets$", function(num) return { mod("ImpaleStacksMax", "BASE", num), read, flag("OurBrings:multiplierImpalesOnEnemy") } end)      -- (what grows with each Impale on the enemy)
	ours("^%+(%d+) to maximum number of elemental infusions$", function(num) return { mod("InfusionMax", "BASE", num), read } end)          -- (said under the numbers: headless.lua OurInfusions)
	ours("^%+(%d+) to maximum (%a+) infusions$", function(num, _, t) return { mod(cap(t) .. "InfusionMax", "BASE", num), read } end)
	ours("^ice crystals have (%d+)%% (%a+) maximum life per (%d+)%% cold resistance you have$", function(num, _, way, div) return { mod("IceCrystalLife", "INC", way == "reduced" and -num or num, { type = "PerStat", stat = "ColdResist", div = tonumber(div) }) } end)      -- Eventide Petals
	ours("^cannot be light stunned while channel?ling$", { flag("StunImmune", when("Channelling")) })                                       -- Ervig's Cane
	ours("^cannot be light stunned by deflected hits$", { mod("AvoidStun", "BASE", 1, pct("DeflectChance", 100)) })                         -- Atziri's Step
	ours("^flammability cannot be inflicted on you$", { flag("IgniteImmune") })                                                             -- Birth of Fury: the chance to be Ignited comes from it
	ours("^damage over time cannot bypass your energy shield$", { flag("OurDotNeverBypasses") })                                            -- Decree of Loyalty
	ours("^equipment/skill gems have no attribute requirements$", { flag("IgnoreAttributeRequirements") })                                 -- The Vertex
	-- the average stays the same, unless the damage is Lucky: the better of two rolls is the maximum three times in four, not two thirds of the way to it
	ours("^rolls only the minimum or maximum damage value for each damage type$", { flag("OurOnlyEnds", nil, ATTACK, 0, inHand) })         -- Skysliver
	ours("^rolls only the minimum or maximum damage value for physical damage$", { flag("OurOnlyEndsPhysical", nil, ATTACK, 0, inHand) })

	---------------------------------------------------------------- lines that can change no number of the build, and why
	---------------------------------------------------------------- Affinities, Assassin's Coins, Bloodforged, runes, essences, Domhan's (batch 4)
	local AILMENTS = bor(KeywordFlag.Bleed, KeywordFlag.Poison, KeywordFlag.Ignite)
	local ally = { type = "MultiplierThreshold", var = "NearbyAlly", threshold = 1 }
	-- every piece of armour you wear, a shield or focus too; an empty slot is no piece (counted in CalcSetup)
	local function allArmour(what) return { type = "MultiplierThreshold", var = "OurArmourPieces", threshold = 1 }, { type = "MultiplierThreshold", var = "OurArmourWithout" .. what, threshold = 0, upper = true } end
	-- what comes back is not rounded up to a whole number a second (ModStore)
	local function pct(stat, percent, actor) return { type = "PercentStat", stat = stat, percent = percent, actor = actor, ourExact = true } end
	-- several lists as one
	local function all(...)
		local out = {}
		for _, l in ipairs({ ... }) do for _, m in ipairs(l) do out[#out + 1] = m end end
		return out
	end
	-- Charges and Rage: how many you have is a setting of its own; the line makes it appear
	for _, c in ipairs({ "Power", "Frenzy", "Endurance" }) do
		local l = c:lower()
		through({ "use" .. c .. "Charges" }, { "^%d+%% chance to gain an? " .. l .. " charge on hit$", "^%d+%% chance to gain an? " .. l .. " charge on kill$", "^%d+%% chance to gain an? " .. l .. " charge when you .+$",
			"^%d+%% chance to gain an? " .. l .. " charge when hit while channelling$", "^%d+%% chance to gain an? " .. l .. " charge on killing an enemy affected by at least %d+ poisons$",
			"^deflecting grants an? " .. l .. " charge if you haven't deflected recently$", "^gain %d+ " .. l .. " charge every second if you've been hit recently$",
			"^gain an? " .. l .. " charge every second if you haven't lost " .. l .. " charges recently$", "^%d+%% chance that if you would gain " .. l .. " charges, you instead gain up to .+$" })
		through({ "minionsUse" .. c .. "Charges" }, { "^%d+%% chance to grant an? " .. l .. " charge to allies in your presence on hit$" })
		ours("^recover (%d+)%% of maximum mana when you consume an? " .. l .. " charge$", function(num) return { mod("ManaRecovery", "BASE", 1, pct("Mana", num), of("Our" .. c .. "Spent")) } end)
	end
	through({ "usePowerCharges", "useFrenzyCharges", "useEnduranceCharges" }, { "^%d+%% chance to gain a power, frenzy, or endurance charge on kill$", "^%d+%% chance to gain an additional random charge when you gain a charge$" })
	through({ "multiplierRage" }, { "^%d+%% chance that if you would gain rage on hit, you instead gain up to your maximum rage$" })
	through({ "multiplierSoulEater" }, { "^eat a soul when you hit a unique enemy, no more than once every [%d%.]+ seconds$" })
	through({ "multiplierCombo" }, { "^skills lose combo %d+%% slower$", "^gain combo from all attack hits$", "^skills can build and retain combo regardless of weapon set$" })
	through({ "multiplierOurDarkness" }, { "^gain %d+ darkness on hit with chaos skills$", "^gain %d+ darkness when you enter stealth$" })
	through({ "multiplierOurCursesOnYou" }, { "^a random curse is inflicted on you when you use a skill, ignoring curse limit$" })
	through({ "multiplierOurBloodstoneLances" }, { "^spear skills inflict a bloodstone lance on hit, up to a maximum of %d+ on each target$" })
	-- what the enemy or you have on: the line gives it, and whether it is there is asked
	through({ "conditionBleedAggravated" }, { "^%d+%% chance to aggravate bleeding on targets you hit with attacks$", "^attack hits aggravate any bleeding on targets which is older than %d+ seconds$" })
	through({ "conditionEnemyMaimed" }, { "^%d+%% chance for attacks to maim on hit against bleeding enemies$", "^enemies are maimed for %d+ seconds after becoming unpinned$", "^maim targets you extract impale from for %d+ seconds$" })
	through({ "conditionEnemyBlinded" }, { "^enemies you shock are blinded for %d+ seconds$", "^warcries inflict blind$", "^blind enemies on hit while you have .+ socketed in your tree$" })
	through({ "conditionEnemyDebilitated" }, { "^debilitate enemies on hit while you have .+ socketed in your tree$" })
	through({ "conditionEnemyCrushed" }, { "^opening blows crush targets$", "^%d+%% chance to crush on hit$" })
	through({ "conditionEnemyPinned" }, { "^physical damage with plant skills is pinning$", "^pin enemies which are primed for pinning$" })
	through({ "conditionEnemyChilled" }, { "^chill nearby enemies when you block$", "^%d+%% chance to chill attackers for %d+ seconds on block$" })
	through({ "conditionOurOvergrown" }, { "^plants have a %d+%% chance to immediately overgrow$" })
	ours("^%d+%% chance to gain nature's archon when your plants overgrow$", { flag("OurNaturesArchon", when("AffectedByArchon")), flag("OurBrings:conditionOurArchon"), flag("OurBrings:conditionOurOvergrown") })
	through({ "conditionOpeningBlow" }, { "^%d+%% increased opening blow threshold$" })
	through({ "buffArcaneSurge" }, { "^gain arcane surge for %d+ seconds after spending a total of %d+%% of your maximum mana$", "^you have arcane surge while on cursed ground$" })
	through({ "buffOnslaught" }, { "^when you stop sprinting, gain onslaught for %d+ seconds if you were sprinting for at least %d+ seconds$", "^you gain onslaught for %d+ seconds on culling strike$", "^you gain onslaught for %d+ seconds when hit$", "^gain onslaught for %d+ seconds when hit$" })
	through({ "conditionIgnited" }, { "^ignites you cause are reflected back to you$" })
	through({ "conditionPoisoned" }, { "^poison you inflict is reflected to you$" })
	through({ "conditionIgnited", "conditionChilled", "conditionShocked" }, { "^elemental ailments other than freeze you inflict are reflected to you$", "^%d+%% increased chance to be afflicted by ailments when hit$" })
	through({ "multiplierOurThornsASecond" }, { "^deal your thorns damage to enemies you stun with melee attacks$" })
	local function exposed(list, ...) local out = {} for _, el in ipairs(list) do out[#out + 1] = flag("Condition:CanApply" .. el .. "Exposure", ...) end return out end
	for _, p in ipairs({ "^%d+%% chance to inflict exposure on hit$", "^attacks with this weapon have %d+%% chance to inflict exposure$", "^inflict elemental exposure on hit$" }) do ours(p, exposed(ELEMENTS)) end
	ours("^inflict elemental exposure on hit while you have .+ socketed in your tree$", exposed(ELEMENTS))
	ours("^inflict elemental exposure to enemies %d+ metres in front of you.*$", exposed(ELEMENTS))
	ours("^inflicts elemental exposure when this weapon fully breaks armour$", exposed(ELEMENTS))
	ours("^inflict (%a+) exposure on igniting an enemy$", function(_, el) return exposed({ cap(el) }) end)
	ours("^inflict (%a+) exposure on shocking an enemy$", function(_, el) return exposed({ cap(el) }) end)
	ours("^inflict (%a+) exposure on critical hit$", function(_, el) return exposed({ cap(el) }) end)
	-- Covered in Ash (the game's buff): 100% increased Magnitude of the Flammability on it (CalcPerform: tools/eng_patch.py)
	ours("^fire skills cover enemies in ash for %d+ seconds on hit$", brings("conditionEnemyCoveredInAsh"))

	-- defence
	ours("^%+(%d+) to evasion rating if you've deflected a hit recently$", function(num) return { mod("Evasion", "BASE", num, when("OurDeflectedRecently")) } end)
	ours("^%+(%d+) to evasion rating per (%d+) lightning damage taken from hits recently$", function(num, _, div) return { mod("Evasion", "BASE", num, { type = "Multiplier", var = "OurLightningTakenRecently", div = tonumber(div) }) } end)
	ours("^%-([%d%.]+) seconds to energy shield recharge delay if all equipped armour items grant energy shield$", function(num) return { mod("EnergyShieldRechargeFaster", "BASE", -num, allArmour("EnergyShield")) } end)
	ours("^%-([%d%.]+) seconds to base energy shield recharge delay$", function(num) return { mod("EnergyShieldRechargeFaster", "BASE", -num) } end)
	ours("^(%d+)%% increased movement speed if all equipped armour items grant evasion rating$", function(num) return { mod("MovementSpeed", "INC", num, allArmour("Evasion")) } end)
	ours("^(%d+)%% of physical damage taken recouped as energy shield$", function(num) return { mod("PhysicalEnergyShieldRecoup", "BASE", num) } end)
	ours("^(%d+)%% of armour also applies to elemental damage for each of your elemental resistances which is below (%d+)%%$", function(num, _, below)
		local out = {}
		for _, low in ipairs(ELEMENTS) do for _, el in ipairs(ELEMENTS) do
			out[#out + 1] = mod("ArmourAppliesTo" .. el .. "DamageTaken", "BASE", num, { type = "StatThreshold", stat = low .. "Resist", threshold = tonumber(below) - 1, upper = true })
		end end
		return out
	end)
	ours("^(%d+)%% increased energy shield recharge rate per (%d+)%% missing energy shield$", function(num, _, div) return { mod("EnergyShieldRecharge", "INC", num, { type = "Multiplier", var = "OurMissingShieldShare", div = tonumber(div), limit = 100 / div }) } end)
	ours("^(%d+)%% increased mana regeneration rate per (%d+)%% missing mana$", function(num, _, div) return { mod("ManaRegen", "INC", num, { type = "Multiplier", var = "OurMissingMana", div = tonumber(div), limit = 100 / div }) } end)
	ours("^(%d+)%% increased mana regeneration rate while an ally is in your presence$", function(num) return { mod("ManaRegen", "INC", num, ally) } end)
	ours("^regenerate ([%d%.]+)%% of maximum life per second while an ally is in your presence$", function(num) return { mod("LifeRegenPercent", "BASE", num, ally) } end)
	ours("^regenerate mana equal to ([%d%.]+)%% of maximum life per second$", function(num) return { mod("ManaRegen", "BASE", 1, pct("Life", num)) } end)
	ours("^(%d+)%% of (%a+) and (%a+) damage taken as (%a+)$", function(num, _, a, b, to) return { mod(cap(a) .. "DamageTakenAs" .. cap(to), "BASE", num), mod(cap(b) .. "DamageTakenAs" .. cap(to), "BASE", num) } end)
	ours("^defend with (%d+)%% of armour while on low life$", function(num) return { mod("ArmourDefense", "MAX", num - 100, when("LowLife")) } end)
	ours("^you count as on full life while you are on low life$", { flag("Condition:FullLife", when("LowLife")) })
	ours("^you count as on full mana while you are on low mana$", { flag("Condition:FullMana", when("LowMana")) })
	ours("^%+(%d+)%% to all maximum elemental resistances while on full runic ward$", function(num) return { mod("ElementalResistMax", "BASE", num, when("OurFullWard")) } end)
	ours("^%+(%d+)%% to all elemental resistances per rune in your equipment$", function(num) return { mod("ElementalResist", "BASE", num, of("OurRunesInEquipment")) } end)
	ours("^(%d+)%% more runic ward regeneration rate per (%d+)%% of maximum runic ward lost from hits recently, up to (%d+)%% more$", function(num, _, div, most)
		return { mod("WardRegen", "MORE", num, { type = "Multiplier", var = "OurWardLostRecently", div = tonumber(div), limit = tonumber(most) / num }) } end)
	ours("^(%d+)%% reduced damage taken from projectile hits$", function(num) return { mod("DamageTakenWhenHit", "INC", -num, when("OurProjectileHits")) } end)
	ours("^(%a+) resistance is unaffected by area penalties$", function(_, el) return { mod(cap(el) .. "Resist", "BASE", 1, of("OurAreaPenalty")) } end)            -- (CalcSetup: tools/eng_patch.py)
	ours("^damage of enemies hitting you is unlucky if you've deflected no hits recently$", function() return unlucky({ "" }, when("OurNoDeflect")) end)
	ours("^(%d+)%% chance for damage of enemies hitting you to be unlucky$", function(num) return { onEnemy(mod("OurUnlucky", "BASE", num)) } end)
	ours("^(%d+)%% of damage taken from deflected hits recouped as life$", function(num) return { mod("OurDeflectedRecoup", "BASE", num) } end)                      -- (CalcDefence)
	ours("^gain maximum energy shield equal to (%d+)%% of total strength requirements of equipped armour items$", function(num) return { mod("EnergyShield", "BASE", num / 100, of("OurStrengthRequired")) } end)
	ours("^you are unaffected by poison$", { flag("PoisonImmune") })
	ours("^you have no mana regeneration$", { flag("NoManaRegen") })
	ours("^you take %+?(%d+)%% of damage from blocked hits while blocking$", function(num) return { mod("BlockEffect", "BASE", num, when("Blocking")) } end)
	ours("^allies in your presence have block chance equal to yours$", { allies(mod("BlockChance", "BASE", 1, pct("BlockChance", 100, "parent"))) })
	ours("^(%d+)%% increased movement speed while on burning, chilled or shocked ground$", function(num) return { mod("MovementSpeed", "INC", num, { type = "Condition", varList = { "OnBurningGround", "OnChilledGround", "OnShockedGround" } }) } end)
	ours("^(%d+)%% less movement and skill speed per dodge roll in the past %d+ seconds$", function(num) return { mod("MovementSpeed", "MORE", -num, of("OurDodgeRolls")), mod("Speed", "MORE", -num, of("OurDodgeRolls")), mod("WarcrySpeed", "MORE", -num, of("OurDodgeRolls")) } end)
	once("HulkingForm", nil, { "^hulking form$" }, { mod("Life", "INC", 7), mod("DamageGainAsPhysical", "BASE", 10), mod("AreaOfEffect", "INC", 10, nil, ATTACK) })     -- (keyword help: one at most)

	-- what comes back
	ours("^recover ([%d%.]+)%% of maximum life over %d+ seconds per combo expended for skill use$", function(num) return { mod("LifeRecovery", "BASE", 1, pct("Life", num), of("OurComboASecond")) } end)
	ours("^recover (%d+)%% of maximum (%a+) when you expend at least (%d+) combo$", function(num, _, res, n) return { mod(cap(res) .. "Recovery", "BASE", 1, pct(cap(res), num), { type = "Multiplier", var = "OurComboASecond", div = tonumber(n), ourExact = true }) } end)
	ours("^recover ([%d%.]+)%% of maximum mana per second if you've frozen a target in the past %d+ seconds$", function(num) return { mod("ManaRecovery", "BASE", 1, pct("Mana", num), when("OurFrozeRecently")) } end)
	ours("^recover ([%d%.]+)%% of your maximum mana per second if you inflicted a curse recently$", function(num) return { mod("ManaRecovery", "BASE", 1, pct("Mana", num), when("OurCursedRecently")) } end)
	ours("^recover (%d+)%% of your maximum life over %d+ seconds when a companion revives$", function(num) return { mod("LifeRecovery", "BASE", 1, pct("Life", num), of("OurMinionDeaths")) } end)
	ours("^recover (%d+)%% of maximum life when one of your minions is revived$", function(num) return { mod("LifeRecovery", "BASE", 1, pct("Life", num), of("OurMinionDeaths")) } end)
	ours("^recover (%d+)%% of the total evasion rating on your equipped items as life over %d+ seconds when you deflect a hit$", function(num) return { mod("LifeRecovery", "BASE", 1, { type = "PercentStat", statList = WORNEV, percent = num, ourExact = true }, of("OurDeflectsASecond")) } end)
	ours("^recover (%d+)%% of your maximum life on reaching low life, no more than once every (%d+) seconds$", function(num, _, sec) return { mod("LifeRecovery", "BASE", 1, pct("Life", num / sec), when("OurLowLifeOften")) } end)
	ours("^recover (%d+)%% of maximum mana when you collect a remnant$", function(num) return { mod("ManaRecovery", "BASE", 1, pct("Mana", num), of("OurRemnantsASecond")) } end)
	ours("^recover (%d+)%% of maximum life when you use a warcry$", function(num) return { mod("LifeRecovery", "BASE", 1, pct("Life", num), of("OurWarcriesASecond")) } end)
	ours("^recover (%d+)%% of maximum runic ward on reaching maximum rage$", function(num) return { mod("WardRecovery", "BASE", 1, pct("Ward", num), of("OurMaxRageASecond")) } end)
	ours("^(%d+)%% chance to recover (%d+)%% of maximum mana when you use a skill$", function(chance, _, num) return { mod("OurManaGainPerUse", "BASE", chance / 100 * num) } end)      -- (CalcOffence)
	ours("^leeche?s? (%d+)%% of maximum life when you cast a spell$", function(num) return { mod("OurLifeGainPerCast", "BASE", num) } end)
	ours("^every (%d+) seconds the next spell you cast yourself ignores upfront costs$", function(sec) return { mod("OurFreeSpellEvery", "BASE", sec, nil, SPELL) } end)                    -- (CalcOffence)

	-- offence
	ours("^%+(%d+) to maximum number of summoned totems which use attacks$", function(num) return { mod("ActiveTotemLimit", "BASE", num, { type = "SkillType", skillTypeList = { SkillType.Attack, SkillType.Melee, SkillType.TotemsAreBallistae } }) } end)      -- (the Skill that places the Totem is no Attack itself)
	ours("^(%d+)%% increased attack speed per attack used recently, up to (%d+)%%$", function(num, _, most) return { mod("Speed", "INC", num, nil, ATTACK, 0, of("OurAttacksRecently", tonumber(most) / num)) } end)
	ours("^(%d+)%% increased critical damage bonus per (%d+)%% increased culling strike threshold$", function(num, _, div) return { mod("OurCritPerCull", "BASE", num / div) } end)        -- (CalcOffence)
	ours("^(%d+)%% increased defiler magnitude$", function(num) return { mod("PhysicalDamage", "MORE", (110 + num / 10) / 1.1 - 100, nil, SPELL, 0, when("OurDefiler")) } end)
	ours("^(%d+)%% increased damage with hits per different skill on cooldown$", function(num) return { mod("Damage", "INC", num, nil, ModFlag.Hit, 0, of("OurSkillsOnCooldown")) } end)
	ours("^(%d+)%% increased damage with bone skills$", function(num) return { mod("Damage", "INC", num, kind("Bone")) } end)
	ours("^(%d+)%% increased critical damage bonus if you have culled an enemy recently$", function(num) return { mod("CritMultiplier", "INC", num, when("OurCulled")) } end)
	ours("^(%d+)%% increased critical hit chance if you have culled an enemy recently$", function(num) return { mod("CritChance", "INC", num, when("OurCulled")) } end)
	ours("^(%d+)%% increased culling strike threshold if you've dealt a culling strike recently$", function(num) return { mod("CullPercent", "INC", num, when("OurCulled")) } end)
	ours("^(%d+)%% increased cost efficiency of spells$", function(num) return { mod("CostEfficiency", "INC", num, nil, SPELL) } end)
	ours("^(%d+)%% increased magnitude of damaging ailments you inflict on targets which are on low life$", function(num) return { mod("AilmentMagnitude", "INC", num, nil, 0, AILMENTS, foe("LowLife")) } end)
	ours("^(%d+)%% increased magnitude of damaging ailments you inflict with opening blows$", function(num) return { mod("AilmentMagnitude", "INC", num, nil, 0, AILMENTS, when("OpeningBlow")) } end)
	ours("^(%d+)%% increased cooldown recovery rate per different skill with a cooldown you've used recently$", function(num) return { mod("CooldownRecovery", "INC", num, of("OurCooldownSkills")), flag("OurBrings:multiplierOurCooldownSkills") } end)
	ours("^(%d+)%% increased attack damage if you've blocked a hit with a blocking skill recently$", function(num) return { mod("Damage", "INC", num, nil, ATTACK, 0, when("ActiveBlockedRecently")) } end)
	ours("^bleeding you inflict on low life targets is aggravated$", { onEnemy(flag("Condition:BleedAggravated", when("LowLife"))) })
	ours("^damage with critical hits against pinned targets is lucky$", { mod("OurCritLuckyChance", "BASE", 100, foe("Pinned")) })
	ours("^lightning damage is lucky against electrocuted targets$", { mod("LightningLuckyHitsChance", "BASE", 100, foe("Electrocuted")) })
	ours("^attack damage with hits is lucky while you are surrounded$", { mod("LuckyHitsChance", "BASE", 100, nil, ATTACK, 0, when("Surrounded")) })
	ours("^projectiles from spells chain %+(%d+) times?$", function(num) return { mod("ChainCountMax", "BASE", num, nil, bor(SPELL, PROJ)) } end)
	ours("^skills deal (%d+)%% increased damage per combo consumed$", function(num) return { mod("Damage", "INC", num, of("ComboStacks"), kind("ComboStacking")) } end)
	ours("^spells have (%d+)%% increased area of effect if you haven't cast a spell recently$", function(num) return { mod("AreaOfEffect", "INC", num, nil, SPELL, 0, when("OurFirstSpell")) } end)
	ours("^your marked targets take (%d+)%% increased damage from critical hits$", function(num) return { mod("OurCritTaken", "BASE", num, foe("Marked")) } end)                                  -- (CalcOffence)
	ours("^(%d+)%% increased area of effect for unarmed attacks per (%d+) intelligence$", function(num, _, div) return { mod("AreaOfEffect", "INC", num, nil, bor(ATTACK, ModFlag.Unarmed), 0, { type = "PerStat", stat = "Int", div = tonumber(div) }) } end)
	ours("^(%d+)%% increased magnitude of poison you inflict per shade you have$", function(num) return { mod("AilmentMagnitude", "INC", num, nil, 0, KeywordFlag.Poison, of("OurShades")) } end)
	ours("^(%d+)%% increased effects of rage$", function(num) return { mod("RageEffect", "INC", num) } end)
	ours("^(%d+)%% increased skill speed while in storm skills you use yourself$", function(num) return { mod("Speed", "INC", num, when("OurInStorm")), mod("WarcrySpeed", "INC", num, when("OurInStorm")) } end)
	ours("^enemies in your storms have %-(%d+)%% to all elemental resistances$", function(num) return { onEnemy(mod("ElementalResist", "BASE", -num), when("OurEnemyInStorm")) } end)
	ours("^(%d+)%% increased magnitudes of non%-curse auras from your skills$", function(num) return { mod("AuraEffect", "INC", num, kind("Aura"), { type = "SkillType", skillType = SkillType.AppliesCurse, neg = true }) } end)
	ours("^(%d+)%% increased duration of poisons you inflict when you've consumed a frenzy charge recently$", function(num) return { mod("EnemyPoisonDuration", "INC", num, when("OurFrenzyConsumed")) } end)
	-- Volatility (keyword help): it explodes after 4 seconds, and for 10 seconds each that did gives 1% of Damage as extra Chaos, 200 at most
	-- (CalcPerform)
	ours("^(%d+)%% increased magnitude of critical weakness inflicted$", function(num) return { mod("OurCriticalWeakness", "INC", num) } end)
	ours("^inflict %d+ critical weakness on enemies within %d+ metres of shades you create$", { flag("ApplyCriticalWeakness") })
	ours("^all damage with attacks contributes to electrocution buildup$", { flag("CanElectrocute", kind("Attack")) })
	ours("^physical damage from hits also contributes to chill magnitude$", { flag("PhysicalCanChill") })
	ours("^physical damage from hits contributes to flammability and ignite magnitudes, freeze buildup, and shock chance$", { flag("PhysicalCanIgnite"), flag("PhysicalCanFreeze"), flag("PhysicalCanShock") })
	ours("^lightning damage from hits does not contribute to shock chance$", { flag("LightningCannotShock") })
	ours("^your hits cannot stun enemies$", { mod("EnemyHeavyStunBuildup", "MORE", -100) })
	ours("^elemental damage from your hits is resisted by the enemy's lowest elemental resistance$", { flag("ElementalDamageUsesLowestResistance") })
	ours("^allies in your presence gain added attack damage equal to (%d+)%% of your main hand weapon's damage$", function(num) return { allies(flag("GainMainHandDmgFromParent")), mod("Multiplier:MainHandDamageToAllies", "BASE", num) } end)
	ours("^bolts fired by crossbow attacks have (%d+)%% chance to not expend ammunition if you've reloaded recently$", function(num) return { mod("ChanceToNotConsumeAmmo", "BASE", num, when("ReloadedRecently")), flag("OurBrings:conditionOurReloaded") } end)
	ours("^damaging attacks which do not already consume endurance charges consume an endurance charges? if able to critically hit$", { mod("OurAlwaysCrit", "BASE", 1, nil, ATTACK, 0, { type = "SkillType", skillType = SkillType.SkillConsumesEnduranceChargesOnUse, neg = true }, of("OurNebulochShare", 100)), flag("OurBrings:multiplierOurNebulochShare") })
	ours("^attacks consume an endurance charge to critically hit$", { mod("OurAlwaysCrit", "BASE", 1, nil, ATTACK, 0, { type = "SkillType", skillType = SkillType.SkillConsumesEnduranceChargesOnUse, neg = true }, of("OurNebulochShare", 100)), flag("OurBrings:multiplierOurNebulochShare") })      -- (its older wording)
	ours("^deal double damage to enemies that are on full life$", { mod("DoubleDamageChance", "BASE", 100, foe("FullLife")) })
	ours("^deal your thorns damage to enemies you critically hit with melee attacks$", { mod("OurThornsOnCrit", "BASE", 100) })
	ours("^gain physical thorns damage equal to ([%d%.]+)%% of item armour on equipped body armour$", function(num) return { mod("PhysicalMin", "BASE", 1, nil, ModFlag.Thorns, 0, pct("ArmourOnBody Armour", num)), mod("PhysicalMax", "BASE", 1, nil, ModFlag.Thorns, 0, pct("ArmourOnBody Armour", num)) } end)
	ours("^enemies take (%d+)%% increased cold damage for each time you have consumed freeze from them in the past %d+ seconds$", function(num) return { onEnemy(mod("ColdDamageTaken", "INC", num, { type = "Multiplier", var = "OurFreezesConsumed", actor = "enemy" })) } end)
	ours("^fangs of agnar inflicts bleeding$", { mod("BleedChance", "BASE", 100, { type = "SkillName", skillName = "Fangs of Agnar" }) })
	ours("^gain %d+ fear overwhelming when you cull a target$", { mod("AreaOfEffect", "INC", 5, nil, ATTACK, 0, of("OurFearOverwhelming", 20)) })                      -- (keyword help)
	ours("^gain (%d+)%% increased critical hit chance each second, up to (%d+)%%%. this critical hit chance is lost whenever you critically hit$", function(num, _, most) return { mod("CritChance", "INC", num, of("OurSecondsNoCrit", tonumber(most) / num)) } end)
	-- Corrupted Blood on the enemy: as much Life lost again as the part says (CalcOffence)
	for _, p in ipairs({ "^critical hits with this weapon inflicts? corrupted blood on hit equal to (%d+)%% of damage dealt$" }) do ours(p, function(num) return { mod("OurCorruptedOnCrit", "BASE", num, nil, ATTACK, 0, inHand) } end) end
	ours("^empowered spells inflict corrupted blood on hit equal to (%d+)%% of damage dealt$", function(num) return { mod("OurCorruptedOnHit", "BASE", num, nil, SPELL, 0, when("Empowered")) } end)
	ours("^hits inflict corrupted blood equal to (%d+)%% of damage$", function(num) return { mod("OurCorruptedOnHit", "BASE", num) } end)
	ours("^ambushing hits inflict corrupted blood equal to (%d+)%% of damage$", function(num) return { mod("OurCorruptedOnHit", "BASE", num, when("Ambushing")) } end)
	ours("^inflicts corrupted blood equal to (%d+)%% of physical hit damage$", function(num) return { mod("OurCorruptedOfPhysical", "BASE", num, nil, ATTACK, 0, inHand) } end)
	ours("^inflict anaemia on hit, increasing additional life loss from corrupted blood by (%d+)%%$", function(num) return { mod("OurAnaemia", "INC", num) } end)
	ours("^gain a? ?(%d+) glory on reaching maximum rage$", function(num) return glory(num, of("OurMaxRageASecond")) end)
	ours("^banners gain (%d+) glory per second$", function(num) return glory(num, kind("Banner")) end)
	ours("^(%d+)%% chance for skills to retain (%d+)%% of glory on use$", function(chance, _, num) return { mod("OurGloryKept", "BASE", chance * num / 100) } end)
	ours("^impales (%d+) times? on hit with slam skills$", function(num) return { mod("OurImpales", "BASE", num, nil, ATTACK, 0, kind("Slam")) } end)
	ours("^minions deal (%d+)%% increased damage per (%d+) of your maximum life$", function(num, _, div) return { minions(mod("Damage", "INC", num, { type = "PerStat", stat = "Life", div = tonumber(div), actor = "parent" })) } end)
	ours("^minions have (%d+)%% increased critical hit chance per (%d+) of your maximum life$", function(num, _, div) return { minions(mod("CritChance", "INC", num, { type = "PerStat", stat = "Life", div = tonumber(div), actor = "parent" })) } end)
	ours("^your minions are gigantic if they have revived recently$", { minions(mod("Life", "MORE", 20), when("OurMinionsRevived")), minions(mod("Damage", "MORE", 20), when("OurMinionsRevived")) })      -- (keyword help)
	ours("^(%d+)%% increased minion damage per different command skill used in the past %d+ seconds$", function(num) return { minions(mod("Damage", "INC", num, { type = "Multiplier", var = "OurCommandsUsed", actor = "parent" })), flag("OurBrings:multiplierOurCommandsUsed") } end)      -- (the settings of both: config.lua)
	ours("^minions break armour equal to (%d+)%% of physical damage dealt$", function(num) return { broken, minions(mod("OurArmourBreakOfPhysical", "BASE", num)) } end)
	ours("^allies in your presence regenerate %d+ rage per second if you have gained rage recently$", all(gives("CompanionRage", "multiplierOurCompanionRage"), gives("AllyRage")))
	ours("^non%-channelling spells cost an additional (%d+)%% of your maximum mana$", function(num) return { mod("ManaCostBase", "BASE", 1, nil, SPELL, 0, { type = "SkillType", skillType = SkillType.Channel, neg = true }, pct("Mana", num)) } end)
	ours("^non%-channelling spells gain (%d+)%% of damage as extra (%a+) damage for each (%d+) current mana you have$", function(num, _, el, div) return { mod("DamageGainAs" .. cap(el), "BASE", num, nil, SPELL, 0, { type = "SkillType", skillType = SkillType.Channel, neg = true }, { type = "PerStat", stat = "OurCurrentMana", div = tonumber(div) }) } end)
	ours("^parried lasts for an additional %+?(%d+) seconds?$", function(num) return { mod("OurParriedSeconds", "BASE", num) } end)
	ours("^your sand disks are vampiric$", { mod("PhysicalDamage", "MORE", 30, when("OurSandDisk")), mod("PhysicalDamageLifeLeech", "BASE", 30, when("OurSandDisk")) })      -- (keyword help)
	ours("^your sand disks deal (%d+)%% more damage against frozen enemies$", function(num) return { mod("Damage", "MORE", num, when("OurSandDisk"), foe("Frozen")) } end)
	-- Blood Ground (keyword help): 100% more Physical Damage for Tornado; 50% of Damage as extra Physical for the other three
	ours("^skills which can be boosted by elemental ground surfaces can also be boosted by blood ground$", { mod("PhysicalDamage", "MORE", 100, { type = "SkillName", skillName = "Tornado" }, when("OurBloodBoosted")),
		mod("DamageGainAsPhysical", "BASE", 50, { type = "SkillName", skillNameList = { "Twister", "Whirling Slash", "Whirlwind Lance" } }, when("OurBloodBoosted")) })
	ours("^the final bolt of crossbow attacks inflicts bleeding on hit$", { mod("OurLastBoltBleeds", "BASE", 100, nil, bor(ATTACK, ModFlag.Crossbow)) })                 -- (CalcOffence)
	ours("^you have divine strikes while on low energy shield$", { flag("OurOnce:DivineStrikes", when("LowEnergyShield")) })
	ours("^dagger skills have (%d+)%% chance to double number of projectiles fired$", function(num) return { mod("ProjectileCount", "MORE", num, nil, bor(PROJ, ModFlag.Dagger)) } end)
	ours("^melee attacks fire an additional projectile$", { mod("ProjectileCount", "BASE", 1, nil, ATTACK, 0, kind("Melee"), kind("Projectile")) })
	ours("^melee attacks fire (%d+) additional projectiles$", function(num) return { mod("ProjectileCount", "BASE", num, nil, ATTACK, 0, kind("Melee"), kind("Projectile")) } end)      -- (the part with the Projectiles is no Melee damage itself)
	ours("^enemies are culled on block$", { mod("CanCull", "FLAG", 1, when("BlockedRecently")) })
	ours("^break armour equal to (%d+)%% of (%a+) damage dealt$", function(num, _, t) return { broken, mod("OurArmourBreakOf" .. cap(t), "BASE", num) } end)              -- (CalcOffence)
	ours("^shield skills fully break armour when they heavy stun targets$", { broken })
	ours("^increases and reductions to projectile speed also apply to projectile damage$", { flag("ProjectileSpeedAppliesToProjectileDamage") })
	ours("^sealed skills have %+(%d+) to maximum seals$", function(num) return { mod("SealCount", "BASE", num) } end)
	ours("^cascadable spells have (%d+)%% chance to echo$", function(num) return { mod("DPS", "MORE", num, nil, SPELL, 0, kind("Cascadable")) } end)                      -- (keyword help: the same place again after a delay)
	ours("^enemies in your presence are ignited as though dealt (%d+) base fire damage$", function(num) return { mod("OurPresenceIgnite", "BASE", num) } end)              -- (CalcOffence)
	ours("^chance to poison is calculated from your base chance to inflict bleeding instead$", { flag("OurPoisonFromBleed") })                                           -- (CalcOffence)
	ours("^chance to inflict bleeding is calculated from your base chance to poison instead$", { flag("OurBleedFromPoison") })
	ours("^aggravating any bleeding with this weapon also aggravates all ignites on the target$", brings("conditionBleedAggravated"))

	ours("^(%d+)%% increased damage with shades$", function(num) return { mod("Damage", "INC", num, { type = "SkillName", skillNameList = { "Shadow Illusion Explosion", "Void Illusion Explosion", "Shade Explosion" } }) } end)      -- (the three skills the game applies it to)
	ours("^(%d+)%% increased magnitude of unholy might buffs you grant$", function(num) return { mod("ExtraAura", "LIST", { mod = mod("Multiplier:UnholyMightMagnitude", "BASE", num) }), flag("OurBrings:minionbuffUnholyMight") } end)
	ours("^maximum base critical hit chance for spells is (%d+)%%$", function(num) return { mod("OurSpellCritCap", "BASE", num, nil, SPELL) } end)                        -- (CalcOffence)
	ours("^sword skills used from ready stance have (%d+)%% chance to be echoed$", function(num) return { mod("DPS", "MORE", num / 2, nil, bor(ATTACK, ModFlag.Sword), 0, when("OurFromReady")) } end)      -- (keyword help: an Echo deals 50% less)
	through({ "conditionEnemyHindered" }, { "^%d+%% chance to hinder enemies on hit with spells$" })
	ours("^alternating every %d+ seconds: take (%d+)%% less damage from hits take (%d+)%% less damage over time$", function(num, _, dot)
		return { mod("DamageTakenWhenHit", "MORE", -num, when("OurHitHalf")), mod("DamageTakenOverTime", "MORE", -tonumber(dot), when("OurDotHalf")) }
	end)
	-- a limit counts where it holds a Skill back: the Frogs of Doedre's Undoing, Earthquake (the calculator works both out)
	local function more(num, ...) return { mod("SkillLimit", "BASE", num, ...), flag("OurHasNumber") } end
	ours("^%+(%d+) to limit for (%a+) skills$", function(num, _, el) return el == "elemental" and more(num, { type = "SkillType", skillTypeList = { SkillType.Fire, SkillType.Cold, SkillType.Lightning } }) or SkillType[cap(el)] and more(num, kind(cap(el))) or { flag("OurNoNumber") } end)
	ours("^curse skills have %+(%d+) to limit$", function(num) return more(num, kind("AppliesCurse")) end)
	through({ "buffArcaneSurge" }, { "^gain arcane surge when a minion dies$" })
	through({ "buffOnslaught" }, { "^gain onslaught for %d+ seconds when a minion dies$", "^%d+%% chance to gain onslaught for %d+ seconds when you kill an enemy affected by abyssal wasting$" })
	through({ "multiplierRage" }, { "^gain %d+ rage when you kill an enemy affected by abyssal wasting$" })

	---------------------------------------------------------------- lines only the trade site still lists, and the other sign of ones above
	-- Corrupting (keyword help): Corrupted Blood equal to 100% of the Damage dealt
	ours("^critical hits with this weapon are corrupting$", { mod("OurCorruptedOnCrit", "BASE", 100, nil, ATTACK, 0, inHand) })
	ours("^empowered spells are corrupting$", { mod("OurCorruptedOnHit", "BASE", 100, nil, SPELL, 0, when("Empowered")) })
	ours("^ambushing hits are corrupting$", { mod("OurCorruptedOnHit", "BASE", 100, when("Ambushing")) })
	ours("^ambushing hits with this weapon are corrupting$", { mod("OurCorruptedOnHit", "BASE", 100, nil, ATTACK, 0, inHand, when("Ambushing")) })
	ours("^attack hits apply incision$", { flag("Condition:CanInflictIncision") })
	for _, t in ipairs({ "", "physical ", "fire ", "cold ", "lightning ", "chaos " }) do
		local n = t:sub(1, -2)
		local lucky = function(...) return { onEnemy(mod("OurLucky" .. cap(n), "BASE", 100, ...)) } end
		ours("^" .. t .. "damage of enemies hitting you is lucky$", function() return lucky() end)
		ours("^" .. t .. "damage of enemies hitting you is lucky during effect$", function() return lucky(when("UsingCharm")) end)
	end
	for t, c in pairs({ cold = "Blue", fire = "Red", lightning = "Green" }) do
		ours("^%+(%d+)%% to maximum " .. t .. " resistance per " .. c:lower() .. " support gem socketed$", function(num) return { mod(cap(t) .. "ResistMax", "BASE", num, { type = "Multiplier", var = c .. "SupportGems" }) } end)
	end
	ours("^cannot cause immobilisation buildup$", { mod("EnemyFreezeBuildup", "MORE", -100), mod("EnemyElectrocuteBuildup", "MORE", -100), mod("EnemyHeavyStunBuildup", "MORE", -100), mod("EnemyPinBuildup", "MORE", -100) })
	ours("^hits with this weapon impale$", { mod("OurImpales", "BASE", 1, nil, ATTACK, 0, inHand) })
	ours("^hits with this weapon impale frozen enemies$", { mod("OurImpales", "BASE", 1, nil, ATTACK, 0, inHand, foe("Frozen")) })
	through({ "conditionEnemyDazed" }, { "^%d+%% increased daze buildup$", "^causes daze buildup equal to %d+%% of damage dealt$" })
	through({ "conditionEnemyIntimidated" }, { "^%d+%% chance to intimidate enemies in your presence on kill$" })
	through({ "conditionEnemyFrozen" }, { "^freezes enemies that are on full life$" })
	ours("^breaks (%d+) armour on critical hit$", function(num) return { mod("OurCritArmourBreak", "BASE", num), broken } end)
	ours("^projectiles from spells fork$", { mod("ForkOnce", "FLAG", true, nil, bor(ModFlag.Projectile, SPELL)), mod("ForkCountMax", "BASE", 1, nil, bor(ModFlag.Projectile, SPELL)) })
	ours("^undead minions deal (%d+)%% more damage per (%d+)%% of maximum life they have missing$", function(num, _, div) return { minions(mod("Damage", "MORE", num, { type = "Multiplier", var = "OurUndeadMissingLife", div = tonumber(div), actor = "parent" }), kind(SkillType.CreatesUndeadMinion)) } end)
	ours("^you can apply (%d+) additional curses$", function(num) return { mod("EnemyCurseLimit", "BASE", num) } end)
	ours("^alternating every %d+ seconds: take (%d+)%% more damage from hits take (%d+)%% more damage over time$", function(num, _, dot)
		return { mod("DamageTakenWhenHit", "MORE", num, when("OurHitHalf")), mod("DamageTakenOverTime", "MORE", tonumber(dot), when("OurDotHalf")) }
	end)
	ours("^ambushing hits with this weapon have %+(%d+)%% chance to inflict bleeding$", function(num) return { mod("BleedChance", "BASE", num, nil, ATTACK, 0, inHand, when("Ambushing")) } end)
	ours("^recover (%d+)%% of maximum life over (%d+) seconds when you use a command skill$", function(num, _, sec) return { mod("LifeRecovery", "BASE", 1, pct("Life", num / tonumber(sec)), when("OurCommandRecently")) } end)
	for _, c in ipairs({ "Power", "Frenzy", "Endurance" }) do
		ours("^when you generate an? " .. c:lower() .. " charge, allies in your presence generate that charge instead$", { flag("OurBrings:minionsUse" .. c .. "Charges"), mod(c .. "Charges", "OVERRIDE", 0) })
	end
	ours("^skills have an? (%d+)%% chance to not consume glory$", function(num) return { mod("OurGloryKept", "BASE", num) } end)
	ours("^(%d+)%% increased maximum divinity per corrupted item equipped$", function(num) return { mod("OurDivinity", "INC", num, { type = "Multiplier", var = "CorruptedItem" }) } end)
	ours("^drop ignited ground while moving, which lasts %d+ seconds and ignites as though dealing fire damage equal to (%d+)%% of your maximum life$", function(num) return { mod("OurPresenceIgnite", "BASE", 1, pct("Life", num)) } end)
	ours("^(%d+)%% of current energy shield also grants elemental damage reduction$", function(num)
		local out = {}
		for _, t in ipairs({ "Fire", "Cold", "Lightning" }) do out[#out + 1] = mod("EnergyShieldAppliesTo" .. t .. "DamageTaken", "BASE", num) end
		return out
	end)
	ours("^%+(%d+) maximum rage for each time you've used a skill that requires glory in the past %d+ seconds, up to (%d+) times$", function(num, _, most) return { mod("MaximumRage", "BASE", num, of("OurGloryUses", tonumber(most))) } end)
	ours("^your current energy shield is added to your armour for determining your physical damage reduction from armour$", { mod("EnergyShieldAppliesToPhysicalDamageTaken", "BASE", 100) })
	-- The Taming, older wording: all three at once (over two lines on the item; the reader puts them together, so no rule for half of it: that broke Berek's rings)
	ours("^wind skills which can be boosted by elemental ground surfaces count as being boosted by ignited, shocked,? and chilled ground$", { mod("OurBoostedByFire", "BASE", 100), mod("OurBoostedByLightning", "BASE", 100), mod("OurBoostedByCold", "BASE", 100) })
	ours("^also be boosted by blood ground$", special["^skills which can be boosted by elemental ground surfaces can also be boosted by blood ground$"])
	nothing("the line after it counts", { "^skills which can be boosted by elemental ground surfaces can$" })
	nothing("the line beside it that says all three counts", { "^wind skills which can be boosted by elemental ground surfaces can be boosted by multiple elemental ground surfaces$" })
	nothing("the item's own total, as it stands on it in the game: the lines count", { "^runic ward: %d+$" })
	ours("^(%d+) to maximum runic ward$", function(num) return { mod("Ward", "BASE", num) } end)
	ours("^%((%d+)%-(%d+)%) to maximum runic ward$", function(num, _, high) return { mod("Ward", "BASE", math.floor((num + tonumber(high)) / 2)) } end)
	ours("^%-%((%d+)%-(%d+)%)%% to all maximum elemental resistances$", function(num, _, low) return { mod("ElementalResistMax", "BASE", -math.floor((num + tonumber(low)) / 2)) } end)
	ours("^wind skills which can be boosted by elemental ground surfaces have: (%d+)%% chance to count as being boosted by ignited ground, (%d+)%% chance to count as being boosted by shocked ground, (%d+)%% chance to count as being boosted by chilled ground$", function(num, _, shock, chill)
		return { mod("OurBoostedByFire", "BASE", num), mod("OurBoostedByLightning", "BASE", tonumber(shock)), mod("OurBoostedByCold", "BASE", tonumber(chill)) }
	end)
	nothing("only other enemies around the one you hit take it", { "^strikes deal splash damage$", "^ignites inflicted with this weapon spread to other enemies that stay within [%d%.]+ metres for [%d%.]+ seconds$",
		"^ignites you inflict spread to other enemies that stay within [%d%.]+ metres for [%d%.]+ seconds$", "^modifiers which make ignite deal damage faster also affect how quickly it spreads$", "^curses you inflict spread to enemies within %d+ metres when cursed enemy dies$",
		"^deal %d+%% of overkill damage to enemies within %d+ metres of the enemy killed$", "^projectiles have %d+%% chance to fork$", "^projectiles have %d+%% chance for an additional projectile when forking$", "^projectiles from dagger skills can chain from any number of bleeding targets$",
		"^spells fire projectiles in a circle$" })
	nothing("it happens when something dies, so not against an enemy that lives", { "^enemies killed with this weapon explode, dealing %d+%% of their maximum life as physical damage per impale on them to targets within %d+ metres$", "^fully armour broken enemies you kill with hits shatter$",
		"^enemies chilled by your hits can be shattered as though frozen$", "^bleeding enemies you kill with hits shatter$", "^%d+%% chance for energy shield recharge to start when you kill an enemy$",
		"^enemies in your presence killed by anyone count as being killed by you instead$", "^purifies on killing blow$", "^when you kill a rare monster, you gain its modifiers for %d+ seconds$", "^on killing a rare monster, a random linked minion gains its modifiers for %d+ seconds$",
		"^%d+%% of blood loss on enemies leeched as life on killing blow$", "^gain %d+ reaper's touch per power of slain rare or unique enemies$" })
	nothing("how many you may have out at once: the numbers go by how many there are", { "^mark skills have %+%d+ to limit$", "^place up to your totem limit when placing a ballista totem$", "^skills which create bells have %+%d+ to limit$", "^%+%d+ to shade limit$", "^you can have any number of companions of different types$",
		"^you can have two companions of different types$" })
	nothing("how long it lasts, not how strong it is", { "^freeze you inflict can be consumed %+%d+ times? before being removed$", "^bells you create are immune to elemental ailments$", "^hits with this weapon do not count towards the number of hits bells take to destroy$", "^raised zombies have infinite duration$",
		"^%d+%% increased archon buff duration$", "^archon recovery period expires %d+%% faster$", "^curses you inflict have infinite duration$", "^withered you inflict has infinite duration$", "^withered does not expire on enemies ignited by you$", "^%d+%% increased armour break duration$", "^%d+%% reduced duration of curses on you$",
		"^shade duration is infinite$", "^shades have %d+%% increased maximum life$", "^%d+%% increased shade duration$", "^shades cannot be damaged by enemies while you have no equipped helmet$", "^offerings have %d+%% increased maximum life$", "^%d+%% increased pin duration$", "^hits have %d+%% chance to refresh bleeding duration$",
		"^hits do not remove the parried debuff while in your main hand$", "^all hits count as consuming the parried debuff while in your main hand$",
		"^modifiers gained this way are lost after %d+ seconds or when you next shapeshift$", "^undead minions cannot be killed$", "^until you take no damage to life for %d+ seconds$" })
	nothing("it slows or holds the enemy; no damage or defence number uses that", { "^hits with this weapon inflict %d+ gruelling madness$", "^minions have %d+%% chance to inflict gruelling madness on hit$", "^enemies in your presence gain %d+ gruelling madness each second$", "^debuffs you inflict have %d+%% increased slow magnitude$",
		"^enemies pinned by you are pacified$", "^knocks back enemies on hit$", "^%d+%% chance to knock back bleeding enemies with hits$", "^surprise enemies in your presence when you break stealth$" })
	nothing("it moves you, or keeps you from being stopped; no damage or defence number uses that", { "^your speed is unaffected by slows while sprinting$", "^dodge roll passes through enemies$", "^divine flight$",
		"^no movement speed penalty from blocking skills$", "^ready stance has %d+%% less movement speed penalty$" })
	nothing("it keeps something off you for a while; the numbers show the moments you can be hit", { "^dodge roll avoids all hits$", "^you cannot be %a+ for %d+ seconds after being %a+$", "^your armour cannot be broken$", "^remove a damaging ailment when you use a command skill$",
		"^energy shield recharge is not interrupted by damage if recharge began recently$" })
	nothing("says when Recharge starts: the page's Recharge is for the time it runs", { "^energy shield recharge starts when you use a mana flask$", "^energy shield recharge starts after spending a total of %d+ mana, no more than once every %d+ seconds$",
		"^your energy shield recharge starts when your minions are revived by the timer$" })
	nothing("what you lose again when it runs out; the setting for it is yours", { "^lose %d+ endurance charge when you take damage from a deflected hit$", "^lose %d+ daresso's dance when you take damage from a hit$", "^lose all power charges on reaching maximum power charges$", "^lose all rage on reaching maximum rage$",
		"^gain %d+ entropic wasting every %d+ seconds? if you haven't perfectly timed a skill recently$", "^lose all entropic wasting when you perfectly time a skill$",
		"^physical damage taken this way causes blood loss$", "^when you cast a spell, set a mana flask with greater than %d+%% of maximum charges remaining to %d+%%$", "^skills have %d+%% chance to not remove charges but still count as consuming them$" })
	nothing("the Skill does more in that stance: pick its part for it", { "^gain sand%-ingrained .+$", "^you are blood%-soaked$" })
	nothing("Blood Loss is only used up by some Skills, and is asked there", { "^%d+%% of physical damage dealt by your hits causes blood loss$" })
	nothing("drops, gold and experience", { "^%d+%% increased experience gain$", "^%d+%% reduced experience gained per %d+ player levels$", "^you cannot increase the rarity of items found$", "^your other modifiers to rarity of items found do not apply$", "^%d+%% increased rarity of items dropped by enemies killed with a critical hit$",
		"^%d+%% increased quantity of gold dropped by slain enemies$" })
	nothing("for other players in your party", { "^when a party member in your presence casts a spell, you sacrifice %d+%% of mana and they leech that mana$", "^remnants you create affect allies in your presence as well as you when collected$", "^recovery from your life flasks cannot be applied to anything other than you$",
		"^allies in your presence regenerate mana equal to %d+%% of your maximum mana per second$" })
	nothing("which one you get is chance", { "^copy a random modifier from each enemy in your presence when you shapeshift to an animal form$", "^every %d+ seconds, gain a random non%-damaging shrine buff for %d+ seconds$" })
	nothing("the game gives no numbers for that Shrine", { "^grants effect of guided %a+ shrine$" })
	nothing("how many Remnants, corpses or Infusions you come by: where a Skill uses one up, the page asks", { "^%d+%% chance when you spawn a remnant for it to be a power charge remnant instead$", "^%d+%% chance to create an additional remnant$", "^remnants you create have %d+%% reduced effect$", "^remnants can be collected from %d+%% further away$",
		"^%d+%% chance to not destroy corpses when consuming them$", "^raise zombie does not consume a corpse or power charge$", "^create a fragment of divinity in your presence every %d+ seconds$" })
	nothing("what may go on the item, or what it is; its lines already show it", { "^%+%d+%% to maximum quality$", "^maximum quality is %d+%%$", "^%d+%% increased desecrated modifier magnitudes$", "^bejewelled$", "^can only be wielded in the main hand$", "^feral$", "^historic$", "^raven%-touched$", "^extra gore$", "^extra blood$", "^virtuous$",
		"^incubating a new modifier on drop$", "^desecration makes this item unstable$", "^passives in radius are conquered by the %a+$", "^can be modified while corrupted$", "^can have %d+ additional .+$", "^can roll .+$", "^catalysts can be applied to this item$", "^[%+%-]%d+ prefix modifiers? allowed$",
		"^[%+%-]%d+ suffix modifiers? allowed$", "^this item gains bonuses from socketed .+$", "^%+%d+ to maximum sockets$", "^corrupting will always result in change$", "^upgrades a socketed rune$", "^transforms all .+$", "^when socketed, transforms all .+$", "^destroys all augment sockets on the item to create a jewel socket$",
		"^when socketed into a unique .+$", "^reflects opposite ring$" })
	nothing("lets you use it, no more", { "^insufficient mana doesn't prevent your sword skills$", "^melee hits count as rampage kills$", "^can consume electrocution from targets as though it was freeze$" })
	nothing("it takes the use of your Life Flasks away; no damage or defence number counts on you using one", { "^cannot use life flasks$" })
	nothing("Reckoning lets your Strikes Splash onto the enemies around the one you hit, over a larger area; that one takes no more", { "^gain %d+ reckoning when hit by an enemy$" })
	nothing("Banners use Glory now, not Valour", { "^banners always have maximum valour$" })
	nothing("whether a Charm is running is asked", { "^use a random charm when you deflect a hit$" })
	nothing("what Bleeding does to you is in no number", { "^you take fire damage instead of physical damage from bleeding$" })
	nothing("how much of your own Armour is Broken is asked where a number uses it", { "^break your armour equal to %d+%% of physical damage you deal with hits$", "^hits against you break armour equal to %d+%% of physical damage$" })
	nothing("it brings a Minion back sooner; the numbers show it alive", { "^one of your persistent minions revives when an offering expires$" })
	nothing("pick the Final Strike as the part of the Skill: its numbers are already for one after the other", { "^final strikes can be performed twice in succession$" })
	nothing("how many you may have out at once: the numbers go by how many there are", { "^%+%d+ to buried blade limit$", "^fissure skills have %+%d+ to limit$" })
	nothing("more of it changes nothing: any amount of Defiler gives the whole bonus", { "^%+%d+ to maximum defiler$" })
	nothing("how long it lasts, not how strong it is", { "^%d+%% increased electrocution duration$", "^%d+%% increased duration of each puppet master stack$", "^tempest bells are destroyed after an additional %d+ hits$", "^pinned you inflict on rare or unique targets can be consumed %+%d+ times? before being removed$",
		"^minions don't die until %d+ seconds after their life is reduced to 0$", "^maximum %d+ fragile regrowth$" })
	nothing("when a Trap or Curse goes off, not how often: how often it does is counted", { "^trap rearm time is %d+ seconds$", "^curse zones erupt after %d+%% reduced delay$", "^curses have no activation delay while you are on low mana$" })
	nothing("it keeps something off you for a while; the numbers show the moments you can be hit", { "^%d+%% reduced armour break taken$", "^allies in your presence have %d+%% reduced duration of ailments on them$", "^cannot be light stunned while attacking$", "^remove a random ailment when you .+$",
		"^remove all damaging ailments when you reach low life$", "^your heavy stun buildup empties %d+%% faster$", "^your elemental resistances cannot be lowered by curses$", "^moving while bleeding doesn't cause you to take extra damage$", "^sacrificing energy shield does not interrupt recharge$",
		"^you have a smoke cloud around you while stationary$" })
	nothing("it moves you, or keeps you from being stopped; no damage or defence number uses that", { "^%d+%% faster dodge roll if you haven't dodge rolled recently$", "^your speed is unaffected by slows while dodge rolling$" })
	nothing("it slows or holds the enemy; no damage or defence number uses that", { "^pinned enemies cannot perform actions$" })
	nothing("only other enemies around the one you hit take it", { "^minions' strikes have melee splash$", "^projectiles have %d+%% chance to fork if you've dealt a melee hit in the past eight seconds$", "^%d+%% chance for spell skills to fire %d+ additional projectiles in a circle$",
		"^when your marks are consumed, they have %d+%% chance to mark another enemy within %d+ metres$", "^slam skills you use yourself have %d+%% increased aftershock area of effect$" })
	nothing("it happens when something dies, so not against an enemy that lives", { "^enemies killed by your hits are destroyed$", "^corpses of enemies you curse are destroyed on kill$",
		"^recover %d+%% of maximum runic ward on kill$", "^burning enemies you kill have an? %d+%% chance to explode, dealing a tenth of their maximum life as fire damage$" })
	nothing("Reaper's Touch kills normal and magic enemies outright, and does nothing more to a boss", { "^gain %d+ reaper's touch when you hit a rare or unique enemy with unarmed attacks$", "^consume all power charges when you enter stealth to gain equivalent reaper's touch$" })
	nothing("it takes 5% to 30% of the enemy's Life once, at the start of the fight", { "^decimating strike$" })
	nothing("what you lose again when it runs out; the setting for it is yours", { "^lose all tailwind when hit$", "^lose all fragile regrowth when hit$", "^remove corrupted blood equal to %d+%% of your maximum life per second$" })
	nothing("the line beside it says how much each Adaptation takes off, and counts them", { "^adapt to the highest elemental damage type of each hit you take$" })
	nothing("Volatility going off is not part of what enemies do to you", { "^%d+%% of volatility physical damage taken as cold damage$" })
	nothing("how many Remnants, corpses or Infusions you come by: where a Skill uses one up, the page asks", { "^%d+%% chance for remnants you pick up to count as picking up an additional remnant$", "^skills have %d+%% chance to not remove elemental infusions but still count as consuming them.*$",
		"^%d+%% chance when collecting an elemental infusion to gain an additional elemental infusion of the same type$", "^%d+%% chance when collecting an elemental infusion to gain another different elemental infusion$", "^every %d+ seconds, gain a verisium infusion$" })
	nothing("the Skill does more in that stance: pick its part for it", { "^gain blood%-soaked after using a skill from ready stance$", "^maintain ready stance when you parry$" })
	nothing("lets you use it, no more", { "^dexterity can satisfy other attribute requirements of melee weapons and melee skills$", "^trarthan rebellion technique$", "^lunar blessing remains active in bear and wyvern forms$",
		"^walking calamity remains active in werewolf and wyvern forms$", "^can allocate passive skills from the random class starting point$" })
	nothing("the game gives no numbers for that Shrine", { "^shrine buffs you gain become vampiric shrine buffs$" })
	nothing("drops, gold and experience", { "^%d+%% reduced quantity of gold dropped by slain enemies$", "^%d+%% increased quantity of fish caught$", "^%d+%% increased rarity of fish caught$", "^%d+%% reduced fishing pool consumption$", "^%d+%% increased fishing line strength$", "^%d+%% increased fishing range$",
		"^karui stone hook$", "^rhoa feather lure$" })
	nothing("the item's other lines are made larger by it, and are shown that way", { "^%d+%% increased explicit [%a ]*modifier magnitudes$", "^%d+%% increased effect of prefixes$", "^%d+%% increased effect of suffixes$" })
	nothing("which one it is differs from copy to copy: your own item says it", { "^%+%d+ to strength, dexterity or intelligence$", "^%d+%% increased strength, dexterity or intelligence$", "^a random .+$", "^%d+ random [%a ]+ modifiers$", "^random stat penalty$", "^four random mage's legacies.*$",
		"^only affects passives in %(very small%-massive%) ring$", "^remembering %d+ songworthy deeds by the line of %(.+%)$" })
	nothing("what may go on the item, or what it is; its lines already show it", { "^bears the mark of the abyssal lord$", "^on corruption, item gains two enchantments$" })
	nothing("left over from the first game: nothing in this one can have it", { "^%+%d+ to level of socketed aura gems$", "^socketed non%-curse aura gems have %d+%% increased aura effect$", "^%+%d+ to maximum number of spectral spirits$", "^triggers level %d+ spectral spirits when equipped$", "^cast level %d+ fire burst on hit$",
		"^grants level %d+ aspect of the %a+ skill$", "^reflects %d+ physical damage to melee attackers$" })
	nothing("how long it lasts, not how strong it is", { "^abyssal wasting you inflict has infinite duration$" })
	nothing("it happens when something dies, so not against an enemy that lives", { "^abyssal wasting you inflict also gives targets %d+%% chance to explode on death, dealing a tenth of their life as physical damage$",
		"^%d+%% chance to revive one of your persistent minions when you kill an enemy affected by abyssal wasting$", "^enemies you kill while they are affected by abyssal wasting grant %d+%% increased flask charges$" })
	nothing("which one it is differs each time", { "^when stealing .+, instead .+ for %d+ seconds$", "^possessed by a random spirit for %d+ seconds on use$" })
	nothing("about the map, not about you", { "^map contains .+$", "^area contains .+$", "^contains %d+ additional shrines to romira$", "^essence monsters in map are bloodbound$", "^strongboxes in map summon bloodbound rare monsters$", "^summoning circles are bent to the will of romira$",
		"^all extra content in map has a chance to be infuenced by the sanguar$", "^blood from slain enemies in map merge to summon the sanguar$" })
	nothing("what may go in the item; the Jewel's own lines count", { "^you can only socket %d+ %a+ jewel in this item$" })
	nothing("how many must stand around you before you are Surrounded: whether you are is asked", { "^require %d+ additional enemies to be surrounded$" })
	nothing("it slows you down in that stance; no damage or defence number uses that", { "^ready stance has %d+%% more movement speed penalty$", "^%d+%% increased movement speed penalty while readied$" })
	nothing("how long it lasts, not how strong it is", { "^buffs on you expire %d+%% faster$", "^%d+%% increased duration of curses on you$" })
	nothing("when a Trap or Curse goes off, not how often: how often it does is counted", { "^curse zones erupt after %d+%% increased delay$" })
	nothing("how far it reaches, not how hard it hits", { "^infinite parry range$", "^%d+%% increased projectile range$", "^%d+%% reduced projectile range$", "^%d+%% increased sand disk travel distance$", "^%d+%% reduced sand disk travel distance$" })
	nothing("no enemy's own healing is counted", { "^enemies you critically hit get %d+%% increased life regeneration rate for %d+ seconds$", "^enemies you critically hit get %d+%% reduced life regeneration rate for %d+ seconds$", "^targets you have extracted impale from cannot ever recover life$" })
	nothing("the game does not say that a Projectile on its way back can Hit the same enemy again", { "^arrows return if they have pierced a target which had fully broken armour$", "^attack projectiles return if they pierced at least %d+ times$" })
	nothing("enemies you kill explode, so not against an enemy that lives", { "^grants effect of dreaming gloom shrine$" })
	nothing("your Life still runs out at the same total", { "^life that would be lost by taking damage is instead reserved until you take no damage to life for %d+ seconds$" })
	nothing("how many Remnants, corpses or Infusions you come by: where a Skill uses one up, the page asks", { "^every second, gain a verisium infusion$", "^remnants have %d+%% chance to have an additional suffix modifier$" })
	nothing("the Forgemark on it; the line it added counts", { "^%a* ?forgemark %(%a+%)$", "^upgrading forgemark$", "^bloodmarked by %a+$", "^bloodmarked by %a+ %(%a+%)$" })
	nothing("left over from the first game: nothing in this one can have it", { "^melee hits count as rampage kills rampage$" })
	nothing("the Forgemark on it; the line it added counts", { "^%a* ?forgemark$" })
	nothing("the end of the line above it, which counts", { "^rune socketed in equipped items$" })
	nothing("it happens when something dies, so not against an enemy that lives", { "^cursed enemies you kill have a %d+%% chance to explode, dealing a quarter of their maximum life as chaos damage$" })
	nothing("drops, gold and experience", { "^expeditions have %+?%d+%% surpassing chance to contain an additional verisium remnant$" })
	nothing("the Spectral Fire deals what the Ignite would have", { "^attack hits inflict spectral fire for %d+ seconds$" })
	-- What no rule had yet (tools/test_every_item.py over every line of every item, 27 Dec 2026)
	ours("^allies in your presence regenerate ([%d%.]+)%% of their maximum life per second$", function(num) return { allies(mod("LifeRegenPercent", "BASE", num)) } end)      -- (a middle roll of Sacred Flame: 2.5%)
	through({ "usePowerCharges", "useFrenzyCharges", "useEnduranceCharges" }, { "^gain a random charge on reaching maximum rage, no more than once every [%d%.]+ seconds$" })
	through({ "conditionEnemyMaimed" }, { "^maim targets you extract impale from for [%d%.]+ seconds$" })
	ours("^increases and reductions to movement speed also apply to energy shield recharge rate$", { flag("MovementSpeedAppliesToEnergyShieldRecharge") })      -- Jiquani's Thesis, in one piece
	for ground, el in pairs({ ignited = "Fire", chilled = "Cold", shocked = "Lightning" }) do
		ours("^wind skills which can be boosted by elemental ground surfaces have (%d+)%% chance to count as being boosted by " .. ground .. " ground$", function(num) return { mod("OurBoostedBy" .. el, "BASE", num) } end)
	end
	-- a middle roll of these is 9.5%, which the calculator's own reading leaves empty
	ours("^projectiles deal ([%d%.]+)%% more hit damage to targets in the first ([%d%.]+) metres of their movement, scaling [du][op]w?n? with distance travelled to reach ([%d%.]+)%% after ([%d%.]+) metres$", function(num, _, near, last, far)
		return { mod("Damage", "MORE", 100, nil, bor(ModFlag.Hit, PROJ), { type = "DistanceRamp", ramp = { { 10 * tonumber(near), num / 100 }, { 10 * tonumber(far), tonumber(last) / 100 } } }) }
	end)
	ours("^%d+%% chance to curse enemies with enfeeble on block$", special["^curse enemies with enfeeble on block$"] or { flag("OurBrings:conditionEnemyCursed") })
	nothing("drops, gold and experience", { "^%d+%% reduced experience gain$" })
	nothing("how many Remnants, corpses or Infusions you come by: where a Skill uses one up, the page asks", { "^skills have %d+%% chance to not remove elemental infusions but still count as consuming them if you've lost an archon buff in the past %d+ seconds$" })
	through({ "conditionOurMountainsTeachings" }, { "^%d+%% surpassing chance per enemy power to gain mountain's teachings on immobilising an enemy if you have the way of the mountain ascendancy passive skill$" })
	ours("^(%d+)%% increased attack speed with maces or sceptres$", function(num) return { mod("Speed", "INC", num, nil, bor(ATTACK, ModFlag.Mace)) } end)
	nothing("for other players in your party", { "^when a party member in your presence casts a spell, you$", "^sacrifice [%d%.]+%% of mana and they leech that mana$" })
	nothing("a heading: the lines under it count", { "^wind skills which can be boosted by elemental ground surfaces have:$" })
	nothing("how long and how often; the line before it counts", { "^for %d+ seconds, every [%d%.]+ seconds while raised$" })
	nothing("the item has one of the three Skills: with that one named, it counts", { "^grants skill: level .* purity of fire, purity of ice or purity of lightning$" })
	nothing("tells how the item is made, not what it does", { "^has %d+ augment sockets? %(hidden%)$", "^has %d+ jewel sockets? %(hidden%)$", "^has a level requirement of %d+ %(hidden%)$", "^can gain .+ custom desecrated modifiers$" })
	nothing("how your steps look", { "^cannon ball footsteps %(hidden%)$" })
	nothing("it says when it is used, not what it does", { "^used when you become poisoned$" })
	nothing("it says when the Flask can be used, not what it does", { "^requires no charge to use$", "^cannot be used more than once per second$", "^requires no charge to use cannot be used more than once per second$" })
	nothing("takes something bad off you, or keeps it off: the numbers are without it", { "^removes curses on use$", "^removes burning on use$", "^removes all burning when used$", "^immunity to ignite during effect$",
		"^grants immunity to ignite for %d+ seconds if used while ignited$", "^grants immunity to bleeding for %d+ seconds if used while bleeding$",
		"^grants immunity to corrupted blood for %d+ seconds if used while affected by corrupted blood$" })
	nothing("it keeps your Minions alive: what they deal is the same", { "^minions cannot die while affected by a life flask$" })
	nothing("how much it is depends on how full your Life or Mana is when you drink", { "^recover all mana when used$", "^excess life recovery added as guard for %d+ seconds$" })
	nothing("each use makes it less, and how often it was used is not known", { "^%d+%% increased duration%. %-%d+%% to this value when used$" })
	-- read, but into something nothing asks for, or that never came true (tools/test_every_item.py: "read, and moves nothing on anybody")
	ours("^sword skills convert (%d+)%% of physical damage to chaos damage$", function(num) return { mod("PhysicalDamageConvertToChaos", "BASE", num, nil, ModFlag.Sword) } end)
	ours("^curses you inflict can affect hexproof enemies$", { flag("CursesIgnoreHexproof") })
	ours("^all damage from hits contributes to freeze buildup$", { flag("CanFreeze") })
	through({ "buffOnslaught" }, { "^%d+%% chance to gain onslaught for %d+ seconds on hit$" })
	for word, sign in pairs({ increased = 1, reduced = -1 }) do      -- (you are the one who is Chilled, not the enemy)
		ours("^hits against you have (%d+)%% " .. word .. " critical hit chance while you are chilled$", function(num) return { onEnemy(mod("CritChance", "INC", num * sign), when("Chilled")) } end)
	end
	ours("^break armour on critical hit with spells equal to (%d+)%% of physical damage dealt$", function(num) return { broken, mod("OurCritArmourBreakOfPhysical", "BASE", num, nil, SPELL) } end)      -- (CalcOffence)
	ours("^(%d+) physical damage taken on minion death$", function(num) return { mod("OurEach", "LIST", { when = "one of your minions dies", what = "Physical Damage to you", n = num, keyOfScaledMod = "n" }) } end)
	ours("^%+(%d+) to level of all tamed companion skills$", function(num) return { mod("GemProperty", "LIST", { keyword = "tame beast", key = "level", value = num, keyOfScaledMod = "value" }) } end)
	ours("^ancestrally boosted attacks deal (%d+)%% increased damage$", function(num) return { mod("AncestralBoostDamage", "INC", num, nil, ATTACK), mod("Damage", "INC", num, nil, ATTACK, 0, when("AncestrallyBoosted"), boostPart("OurBoostRest")) } end)      -- (the first is for the calculator's own Boosts, the second for ours: tools/eng_patch.py says how much of each)
	ours("^(%d+)%% increased area of effect of ancestrally boosted attacks$", function(num) return { mod("AncestralBoostAreaOfEffect", "INC", num, nil, ATTACK), mod("AreaOfEffect", "INC", num, nil, ATTACK, 0, when("AncestrallyBoosted"), boostPart("OurBoostRest")) } end)
	for word, sign in pairs({ increased = 1, reduced = -1 }) do
		ours("^boosted skills deal (%d+)%% " .. word .. " damage$", function(num) return { mod("Damage", "INC", num * sign, { type = "Condition", varList = { "AncestrallyBoosted", "OurVampiricUse" } }, boostPart("OurBoostShare")) } end)
		ours("^boosted skills have (%d+)%% " .. word .. " area of effect$", function(num) return { mod("AreaOfEffect", "INC", num * sign, { type = "Condition", varList = { "AncestrallyBoosted", "OurVampiricUse" } }, boostPart("OurBoostShare")) } end)
	end
	-- (read as part of the Hit with the weapon, which an Ailment is not: it moved nothing)
	for word, flagOf in pairs({ bleeding = KeywordFlag.Bleed, poison = KeywordFlag.Poison, ignite = KeywordFlag.Ignite, ignites = KeywordFlag.Ignite }) do
		for how, sort in pairs({ increased = { "INC", 1 }, reduced = { "INC", -1 }, more = { "MORE", 1 }, less = { "MORE", -1 } }) do
			ours("^(%d+)%% " .. how .. " magnitude of " .. word .. " inflicted with this weapon$", function(num) return { mod("AilmentMagnitude", sort[1], sort[2] * num, nil, 0, flagOf, inHand) } end)
		end
	end
	ours("^(%d+)%% of thorns damage leeched as life$", function(num) return { mod("DamageLifeLeech", "BASE", num, nil, ModFlag.Thorns),
		mod("OurEach", "LIST", { when = "your Thorns have dealt 1,000 Damage", what = "life", n = num * 10, keyOfScaledMod = "n" }) } end)
	nothing("Minions need no Accuracy: enemies cannot evade them", { "^%d+%% increased minion accuracy rating$", "^minions have %d+%% increased accuracy rating$" })
	nothing("Freeze builds up from what a Hit deals; there is no chance to raise", { "^%d+%% chance to freeze$" })
	-- (Curses on you are asked for only where something brings the question along)
	ours("^(%d+)%% more damage taken while cursed$", function(num) return { flag("OurBrings:multiplierOurCursesOnYou"), mod("DamageTaken", "MORE", num, { type = "MultiplierThreshold", var = "CurseOnSelf", threshold = 1 }) } end)
	ours("^(%d+)%% reduced movement speed while cursed$", function(num) return { flag("OurBrings:multiplierOurCursesOnYou"), mod("MovementSpeed", "INC", -num, { type = "MultiplierThreshold", var = "CurseOnSelf", threshold = 1 }) } end)
	ours("^you count as on low life while at %d+%% of maximum mana or below$", { flag("Condition:LowLife", when("LowMana")) })
	ours("^you count as on low mana while at %d+%% of maximum life or below$", { flag("Condition:LowMana", when("LowLife")) })
	nothing("each such jewel names one: with that one, it counts", { "^only affects passives in ring$", "^glorifying the defilement of .+ souls in tribute to$", "^remembering .+ songworthy deeds by the line of$" })
	return
end

local check, count = L.check, L.count
local function offer(o, name) o.ourOffer = name return o end
-- itemskills.lua has the same setting for a Skill, and that one counts it: twice would be double
local function again(o) o.apply = function() end return o end
local function offerFor(skill, o) o.ifMult, o.ifSkill = nil, skill return o end      -- (shown for that Skill too)
return {
	offer(check("conditionOurGuardUp", "Is your Guard up?", "OurGuardUp", "Guard takes the damage of Hits before your Life and Energy Shield do. What you wear gives it for a few seconds at a time, and only the highest Guard counts."), "OurGuardUp"),
	offer(count("multiplierOurSprintSeconds", "# of seconds you Sprinted before you stopped:", "OurSprintSeconds", "Each second gives 4% of your maximum Life as Guard, up to 20%. Left empty, none is counted."), "OurSprintSeconds"),
	offer(count("multiplierOurDamageBlockedASecond", "How much Damage you Block each second:", "OurDamageBlockedASecond", "It is Recouped as Mana. Left empty, none is counted."), "OurDamageBlockedASecond"),
	offer(check("conditionOurWardDamaged", "Has your Runic Ward been damaged Recently?", "OurWardDamaged"), "OurWardDamaged"),
	offer(count("multiplierOurMissingArmour", "How much of your Armour is Broken:", "OurMissingArmour", "Pledge of Absolution turns it into Deflection Rating. Left empty, none is missing."), "OurMissingArmour"),
	offer(check("conditionOurShieldBelowHalf", "Is your Energy Shield below half?", "OurShieldBelowHalf"), "OurShieldBelowHalf"),
	offer(count("multiplierOurLifeLostToHits", "How much Life you lost to Hits in the past 8 seconds:", "OurLifeLostToHits", "Part of it becomes Armour. Left empty, none is counted."), "OurLifeLostToHits"),
	offer({ var = "ourKnightErrant", type = "list", ifCond = "OurArmourHalf", label = "Which half of your boots is on:", tooltip = "It changes every 5 seconds: first increased Armour, then increased Evasion Rating.",
		list = { { val = "NONE", label = "None" }, { val = "OurArmourHalf", label = "Armour" }, { val = "OurEvasionHalf", label = "Evasion Rating" } },
		apply = function(val, modList) if val and val ~= "NONE" then modList:NewMod("Condition:" .. val, "FLAG", true, "Config", { type = "Condition", var = "Combat" }) end end }, "OurArmourHalf"),
	offer(count("multiplierOurLifeOverflow", "% of your maximum Life you have above it (Overflow):", "OurLifeOverflow", "Recovery that Overflows can take you up to 50% above your maximum. Left empty, none is counted."), "OurLifeOverflow"),
	offer(count("multiplierOurWardOverflow", "% of your maximum Runic Ward you have above it (Overflow):", "OurWardOverflow", "Recovery that Overflows can take you up to 50% above your maximum. Left empty, none is counted."), "OurWardOverflow"),
	offer(check("conditionOurFortified", "Are you Fortified?", "OurFortified", "+50% to maximum Block chance, +50% to Block chance and double Stun Threshold. You gain it when you Block a Hit with your Shield Raised."), "OurFortified"),
	offer(again(count("multiplierOurEnduranceSpent", "# of Endurance Charges you consume each second:", "OurEnduranceSpent", "Each recovers Life. Left empty, none is counted.")), "OurEnduranceSpent"),
	offer(count("multiplierOurOfferingDamage", "How much Damage your Offerings take each second:", "OurOfferingDamage", "Part of it is Recouped as your Life. Left empty, none is counted."), "OurOfferingDamage"),
	offer(count("multiplierOurCorruptedBloodRemoved", "How much Corrupted Blood your Hits removed Recently:", "OurCorruptedBloodRemoved", "Viper's Pledge gives Life Regeneration for it. Left empty, none is counted."), "OurCorruptedBloodRemoved"),
	offer(count("multiplierOurUndeadMissingLife", "% of their maximum Life your Undead Minions are missing:", "OurUndeadMissingLife", "They cannot be killed with Umbilicus Immortalis, but deal less damage the more Life they are missing. Left empty, none is missing."), "OurUndeadMissingLife"),
	offer(count("multiplierOurCompanionRage", "How much Rage your Companions have:", "OurCompanionRage", "Each point of Rage is 1% more Attack Damage, 30 at most. Left empty, none is counted."), "OurCompanionRage"),
	-- what your Hits do
	offer(check("conditionOurSundered", "Is the enemy's Armour Sundered?", "OurSundered", "Fully Broken Armour can be Sundered: 25% more Physical Damage from Hits on top of it."), "OurSundered"),
	offer(count("multiplierOurSpiritsOfNgamahu", "# of Spirits of Ngamahu you have summoned:", "OurSpiritsOfNgamahu", "Each makes Ancestral Boosts on your skills stronger. Left empty, none is counted."), "OurSpiritsOfNgamahu"),
	offer(check("conditionOurHolyflame", "Is this Strike Holyflame Boosted?", "OurHolyflame", "One Strike every 8 seconds: all its Physical Damage becomes Fire, and enemies it Ignites take 20% more. It shows that one Strike, not a whole fight."), "OurHolyflame"),
	offer(check("conditionOurLastBolt", "Do you keep paying Life for the last bolt?", "OurLastBolt", "Your crossbow never has to reload then, for that much Life each shot."), "OurLastBolt"),
	offer(check("conditionOurFreeAmmo", "Are you not using up bolts right now?", "OurFreeAmmo", "A Reload of an empty clip can give 4 seconds without using bolts. It shows those seconds, not a whole fight."), "OurFreeAmmo"),
	offer(count("multiplierOurBoltsLoaded", "# of bolts loaded for you each second (on Kill):", "OurBoltsLoaded", "They put off your next reload. Left empty, none is counted."), "OurBoltsLoaded"),
	offer(count("multiplierOurSecondsInactive", "# of seconds you used another skill before this one:", "OurSecondsInactive", "Ammunition you are not using gains one bolt over its clip each second. Left empty, none is counted."), "OurSecondsInactive"),
	offer(count("multiplierOurExplosiveRhythm", "Explosive Rhythm:", "OurExplosiveRhythm", "Each gives Grenade Skills 10% increased Cooldown Recovery, up to 10. Left empty, none is counted."), "OurExplosiveRhythm"),
	offer(count("multiplierOurExplosiveFervour", "# of different Grenade Skills in your Explosive Fervour:", "OurExplosiveFervour", "10 Explosive Rhythm turn into it for 10 seconds: 15% increased Attack Speed for each different Grenade Skill you used, and Grenade Skills fire one more Projectile and use up no Cooldown. It shows those seconds, not a whole fight. Left empty, none is counted."), "OurExplosiveFervour"),
	offer(check("conditionOurFinality", "Do you have Finality?", "OurFinality", "100% increased Critical Hit Chance with Final Strikes. You gain it by spending Combo."), "OurFinality"),
	offer(check("conditionOurBrokenStance", "Does the enemy have a Broken Stance?", "OurBrokenStance", "Each of your Hits then adds a fifth of the Physical Damage of the Hit that broke its stance."), "OurBrokenStance"),
	offer(count("multiplierOurWindBlades", "# of Wind Blades that go off each second:", "OurWindBlades", "Each deals a fifth of the Physical Damage of the Hit that left it. They go off 2 seconds after the last one was added, 10 at most. Left empty, none is counted."), "OurWindBlades"),
	offer(count("multiplierOurBloodLoss", "How much Blood Loss is on you:", "OurBloodLoss", "An Attack that consumes Blood-Soaked gains Physical Damage for it. Left empty, none is counted."), "OurBloodLoss"),
	offer(count("multiplierOurEntropicWasting", "# of Entropic Wasting on you:", "OurEntropicWasting", "Each deals Chaos Damage to you every second while you are not on Low Life. Left empty, none is counted."), "OurEntropicWasting"),
	offer(check("conditionOurReachedLowLife", "Did you reach Low Life in the past 20 seconds?", "OurReachedLowLife", "Redbeak counts you as on Low Life for that long."), "OurReachedLowLife"),
	offer(check("conditionOurSnared", "Is the enemy Snared?", "OurSnared", "It takes 20% increased Melee Damage."), "OurSnared"),
	offer(check("conditionOurMoltenGold", "Is the enemy covered in Molten Gold?", "OurMoltenGold", "It takes half of the Physical, Cold and Lightning Damage of your Hits as Fire Damage."), "OurMoltenGold"),
	offer(check("conditionOurNoneNear", "Are no enemies in your Presence?", "OurNoneNear", "Lioneye's Glare Repeats more often then."), "OurNoneNear"),
	offerFor("Thorns", offer(count("multiplierOurThornsASecond", "# of times each second your Thorns deal their damage:", "OurThornsASecond", "Each time an enemy's Melee Hit (or any Hit, with some items) strikes you. Hits of your own that deal your Thorns damage are added by themselves. Left empty, none is counted."), "OurThornsASecond")),
	-- armour, jewellery, runes
	offer(count("multiplierOurRunefathersBoast", "# of Runefather's Boast you have:", "OurRunefathersBoast", "Each gives +1 to Armour, Evasion Rating and Stun Threshold until you die or change area, up to 10,000. Left empty, none is counted."), "OurRunefathersBoast"),
	offer(check("conditionOurRedblade", "Do you have Redblade Ferocity?", "OurRedblade", "Your Shield Skills always Critically Hit for 8 seconds after a Warcry that counts at least 20 Power. One boss is 20."), "OurRedblade"),
	offer(count("multiplierOurDaressosDance", "# of Daresso's Dance you have:", "OurDaressosDance", "Each gives Deflection Rating equal to 10% of your Evasion Rating and 2% increased Skill Speed, up to 10. Left empty, none is counted."), "OurDaressosDance"),
	offer(check("conditionOurHitOften", "Does something Hit you at least every 10 seconds?", "OurHitOften", "A Hit turns each Fragile Regrowth into 10% of your maximum Life and Mana over 4 seconds. One comes each second, so that is what comes back each second."), "OurHitOften"),
	offer(count("multiplierOurRunicBinding", "# of Runic Bindings on you:", "OurRunicBinding", "Each takes 10% of your increased Spell Damage and 2% of your Cost Efficiency, up to 10. Left empty, none is counted."), "OurRunicBinding"),
	offer(count("multiplierOurUnboundPotential", "Unbound Potential:", "OurUnboundPotential", "Each gives 20% increased Damage and 10% increased Armour and Energy Shield, up to 10. You lose one every 5 seconds. Left empty, none is counted."), "OurUnboundPotential"),
	offer(count("multiplierOurOverencumbrance", "# of Overencumbrance on you:", "OurOverencumbrance", "Each Dodge Roll adds one for 4 seconds, and each Slows you by 10%. Left empty, none is counted."), "OurOverencumbrance"),
	offer(count("multiplierOurFearIncarnate", "Fear Incarnate:", "OurFearIncarnate", "Each gives 10% increased Culling Strike Threshold, up to 20. Left empty, none is counted."), "OurFearIncarnate"),
	offer(check("conditionOurOwnArmourBroken", "Is your own Armour Fully Broken?", "OurOwnArmourBroken", "Your Strikes gain 15% of Damage as Extra Lightning Damage then."), "OurOwnArmourBroken"),
	offer(check("conditionOurMinionDrained", "Does each Spell take Life from a Minion?", "OurMinionDrained", "It needs a Minion near you that still has Life to give."), "OurMinionDrained"),
	offer(count("multiplierOurFlaskChargesTaken", "# of Mana Flask Charges each Spell takes:", "OurFlaskChargesTaken", "What your Mana Flask holds above half of its Charges when you cast. Left empty, none is counted."), "OurFlaskChargesTaken"),
	offer(count("multiplierOurBunkerbusters", "# of times you cast Bunkerbuster each second:", "OurBunkerbusters", "Each takes some seconds off your Minions' Revival timer. Left empty, none is counted."), "OurBunkerbusters"),
	offer(count("multiplierOurWarcriesAtRage", "# of Warcries you use each second at maximum Rage:", "OurWarcriesAtRage", "Usually far less than one, such as 0.2. Each recovers Life for all of your maximum Rage. Left empty, none is counted."), "OurWarcriesAtRage"),
	offer(check("conditionOurIgnitesThem", "Does each use Ignite an enemy?", "OurIgnitesThem", "Fireflower deals Fire Damage to you each time."), "OurIgnitesThem"),
	offer(check("conditionOurPetrified", "Do you have Petrified Blood?", "OurPetrified", "For 10 seconds: Armour equal to your unreserved Life, and 20% of the Life a Hit takes is lost over the next 4 seconds instead, half as much again."), "OurPetrified"),
	offer(check("conditionOurBloodOnYou", "Is there Corrupted Blood on you?", "OurBloodOnYou", "Each time you lose Life you lose more of it for as long as there is some."), "OurBloodOnYou"),
	offer(count("multiplierOurBloodOnEnemy", "How much Corrupted Blood is on the enemy:", "OurBloodOnEnemy", "Inflicting Parried deals part of it as Physical Damage. Left empty, none is counted."), "OurBloodOnEnemy"),
	offer(check("conditionOurOnBloodGround", "Is the enemy on the Blood Ground you leave?", "OurOnBloodGround"), "OurOnBloodGround"),
	offer(count("multiplierOurGloryEvents", "# of times each second you gain Glory that way:", "OurGloryEvents", "Each kill, Warcry, Hit on you or Mark that activates, as your item says. Left empty, none is counted."), "OurGloryEvents"),
	offer(check("conditionOurLifeFlaskRecently", "Have you used a Life Flask Recently?", "OurLifeFlaskRecently"), "OurLifeFlaskRecently"),
	offer(check("conditionOurRunefathersChallenge", "Is Runefather's Challenge on the enemy?", "OurRunefathersChallenge", "It gives the enemy 5 more Power, which your Warcries count."), "OurRunefathersChallenge"),
	offer(count("multiplierOurMadnessOnEnemy", "# of Gruelling Madness on the enemy:", "OurMadnessOnEnemy", "Each gives it 1 more Power, which your Warcries count, up to 10. Left empty, none is counted."), "OurMadnessOnEnemy"),
	offer(count("multiplierOurRunicPlates", "# of Runic Plates on you:", "OurRunicPlates", "The Skill Runic Tempering gives them; each adds to your Thorns. Left empty, none is counted."), "OurRunicPlates"),
	-- Affinities, coins, Bloodforged, essences, Domhan's
	offer(count("multiplierOurPowerSpent", "# of Power Charges you consume each second:", "OurPowerSpent", "Each brings back Mana. Left empty, none is counted."), "OurPowerSpent"),
	offer(again(count("multiplierOurFrenzySpent", "# of Frenzy Charges you consume each second:", "OurFrenzySpent", "Each brings back what your item says. Left empty, none is counted.")), "OurFrenzySpent"),
	offer(check("conditionOurDeflectedRecently", "Have you Deflected a Hit Recently?", "OurDeflectedRecently"), "OurDeflectedRecently"),
	offer(count("multiplierOurLightningTakenRecently", "How much Lightning Damage you took from Hits Recently:", "OurLightningTakenRecently", "It gives Evasion Rating. Left empty, none is counted."), "OurLightningTakenRecently"),
	offer(count("multiplierOurMissingShieldShare", "% of your Energy Shield that is missing:", "OurMissingShieldShare", "It makes the rest recharge faster. Left empty, your Energy Shield is full."), "OurMissingShieldShare"),
	offer(check("conditionOurFullWard", "Is your Runic Ward full?", "OurFullWard"), "OurFullWard"),
	offer(count("multiplierOurWardLostRecently", "% of your maximum Runic Ward you lost to Hits Recently:", "OurWardLostRecently", "The more you lost, the faster it comes back. Left empty, none is counted."), "OurWardLostRecently"),
	offer(count("multiplierOurDodgeRolls", "# of times you Dodge Rolled in the past 20 seconds:", "OurDodgeRolls", "Each slows your movement and your Skills. Left empty, none is counted."), "OurDodgeRolls"),
	offer(count("multiplierOurComboASecond", "How much Combo you spend each second:", "OurComboASecond", "A Skill that spends 10 Combo every 5 seconds is 2. Left empty, none is counted."), "OurComboASecond"),
	offer(check("conditionOurFrozeRecently", "Have you Frozen an enemy in the past 8 seconds?", "OurFrozeRecently"), "OurFrozeRecently"),
	offer(check("conditionOurCursedRecently", "Have you Cursed an enemy Recently?", "OurCursedRecently"), "OurCursedRecently"),
	offer(count("multiplierOurDeflectsASecond", "# of Hits you Deflect each second:", "OurDeflectsASecond", "Each brings back Life. Left empty, none is counted."), "OurDeflectsASecond"),
	offer(check("conditionOurLowLifeOften", "Do you drop to Low Life again and again?", "OurLowLifeOften", "It then brings back Life each time it is ready. Off: it is not counted."), "OurLowLifeOften"),
	offer(count("multiplierOurRemnantsASecond", "# of Remnants you pick up each second:", "OurRemnantsASecond", "Usually far less than one, such as 0.3. Left empty, none is counted."), "OurRemnantsASecond"),
	offer(count("multiplierOurWarcriesASecond", "# of Warcries you use each second:", "OurWarcriesASecond", "Usually far less than one, such as 0.2. Left empty, none is counted."), "OurWarcriesASecond"),
	offer(count("multiplierOurMaxRageASecond", "# of times each second you reach maximum Rage:", "OurMaxRageASecond", "Usually far less than one, such as 0.1. Left empty, none is counted."), "OurMaxRageASecond"),
	offer(count("multiplierOurAttacksRecently", "# of Attacks you used Recently:", "OurAttacksRecently", "Recently is the past 4 seconds. Each makes you attack faster, up to 12. Left empty, none is counted."), "OurAttacksRecently"),
	offer(count("multiplierOurSkillsOnCooldown", "# of your Skills that are on Cooldown:", "OurSkillsOnCooldown", "Each different one makes your Hits stronger. Left empty, none is counted."), "OurSkillsOnCooldown"),
	offer(check("conditionOurCulled", "Have you Culled an enemy Recently?", "OurCulled"), "OurCulled"),
	offer(count("multiplierOurShades", "# of Shades you have:", "OurShades", "Each makes your Poison stronger. Left empty, none is counted."), "OurShades"),
	offer(check("conditionOurInStorm", "Do you stand in one of your own Storms?", "OurInStorm"), "OurInStorm"),
	offer(check("conditionOurFirstSpell", "Is this the first Spell you cast in 4 seconds?", "OurFirstSpell", "It then has more Area of Effect. Off: you keep casting Spells, and it does not."), "OurFirstSpell"),
	offer(check("conditionOurEnemyInStorm", "Is the enemy in one of your Storms?", "OurEnemyInStorm"), "OurEnemyInStorm"),
	offer(check("conditionOurFrenzyConsumed", "Have you consumed a Frenzy Charge Recently?", "OurFrenzyConsumed"), "OurFrenzyConsumed"),
	offer(count("multiplierOurVolatilePower", "# of Volatility that exploded in the past 10 seconds:", "OurVolatilePower", "Each gives 1% of Damage as extra Chaos Damage, up to 200. Each also deals 100 Physical Damage to you when it explodes, 4 seconds after the last one was gained. Left empty, none is counted."), "OurVolatilePower"),
	offer(count("multiplierOurFreezesConsumed", "# of times you consumed Freeze from this enemy in the past 8 seconds:", "OurFreezesConsumed", "Each makes it take more Cold Damage. Left empty, none is counted."), "OurFreezesConsumed"),
	offer(count("multiplierOurFearOverwhelming", "# of Fear Overwhelming you have:", "OurFearOverwhelming", "Each gives your Attacks 5% increased Area of Effect, up to 20. Left empty, none is counted."), "OurFearOverwhelming"),
	offer(count("multiplierOurSecondsNoCrit", "# of seconds since your last Critical Hit:", "OurSecondsNoCrit", "Your Critical Hit Chance grows each second until you Critically Hit. Left empty, none is counted."), "OurSecondsNoCrit"),
	offer(check("conditionOurBloodBoosted", "Is the Skill Boosted by Blood Ground?", "OurBloodBoosted", "Tornado then deals 100% more Physical Damage. Twister, Whirling Slash and Whirlwind Lance gain half of their Damage as extra Physical Damage. For Cyclone, pick its Blood-Enhanced part instead."), "OurBloodBoosted"),
	offer(check("conditionOurFromReady", "Do you use your Sword Skills from Ready Stance?", "OurFromReady", "Some of them are then Echoed: once more at half the Damage."), "OurFromReady"),
	offer({ var = "ourTakenHalf", type = "list", ifCond = { "OurHitHalf", "OurDotHalf" }, label = "Which half of your helmet is on:", tooltip = "It changes every 5 seconds: first less Damage taken from Hits, then less Damage taken over time.",
		list = { { val = "NONE", label = "None" }, { val = "OurHitHalf", label = "Damage from Hits" }, { val = "OurDotHalf", label = "Damage over time" } },
		apply = function(val, modList) if val and val ~= "NONE" then modList:NewMod("Condition:" .. val, "FLAG", true, "Config", { type = "Condition", var = "Combat" }) end end }, "OurHitHalf"),
	offer(count("multiplierOurGloryUses", "# of Skills that need Glory used in the past 6 seconds:", "OurGloryUses", "Each raises your maximum Rage. Left empty, none is counted."), "OurGloryUses"),
}
