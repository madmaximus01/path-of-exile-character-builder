-- Our own reading rules for wording the calculator's text reader does not know yet (Path of Exile 2, patch 1.0).
-- tools/eng_patch.py copies this file to Modules/OurRules.lua in the app's engine copy and hooks it into
-- Modules/ModParser.lua: it is loaded once the reader's word lists exist, and its parse() is tried on every line
-- the calculator cannot read in full. the calculator's own files are never edited by hand. When the calculator learns a wording itself, the calculator's
-- reading wins: ours is only tried on lines the calculator leaves unread.
--
-- What each rule turns a line into is one of the calculator's own modifier names wherever the calculator's maths has one. A few
-- mechanics are new in 1.0 and the calculator's maths has nothing for them yet (Daze, Glory, Archon buffs, Shades...):
-- those lines are read into a plainly named modifier that nothing adds up, so they stop showing as unread but
-- change no number; tools/eng_gaps.py counts them apart. Meanings come from the game's own text and its
-- keyword help (data/raw/tables/English/KeywordPopups.json), never guessed.
local L = ...
local mod, flag = L.mod, L.flag
-- Our words are kept apart from the calculator's own lists and only lent to them while a line the calculator could not read is tried
-- again (parse(), at the end), so they can never change how the calculator reads a line it reads itself.
local names, tags, flags, pre, special = {}, {}, {}, {}, {}
local engLists = { L.modNameList, L.modTagList, L.modFlagList, L.preFlagList, L.specialModList }
local ourLists = { names, tags, flags, pre, special }
local bor = OR64
local O = { rewrites = {}, noMaths = {} }
O.lists = { names = names, tags = tags, flags = flags, pre = pre, special = special } -- for checks

local function none(name) O.noMaths[name] = true return name end

-- 1. Same meaning, new words. Each pair rewrites the (lower case) line into wording the calculator already reads; tried
--    only when the calculator cannot read the line as it stands.
local function rw(from, to) O.rewrites[#O.rewrites + 1] = { from, to } end
rw("if you have dodge rolled recently", "if you've dodge rolled recently")
rw("if you've been hit recently", "if you have been hit recently")
rw(" a target$", " an enemy")
rw(" a target ", " an enemy ")
rw("^(%d+)%% chance to build an additional combo on hit", "%1%% chance to build an additional combo")
rw("^attacks have (%d+)%% chance to maim on hit", "%1%% chance to maim on hit with attacks")
rw("^(%d+)%% chance for attacks to maim on hit against (%a+) enemies", "%1%% chance to maim on hit with attacks against %2 enemies")
rw("for each different (%a+) you've used recently", "per different %1 used recently")
rw("for each different (%a+) you've cast in the last eight seconds", "per different %1 cast in the past 8 seconds")
rw("^(%d+)%% increased (.-) per (.-), up to a maximum of (%d+)%%$", "%1%% increased %2 per %3, up to %4%%")
rw("^(%d+)%% increased (.-) for each (.-), up to (%d+)%%$", "%1%% increased %2 per %3, up to %4%%")
rw("against targets that are on low life", "against enemies that are on low life")
rw("if your hits have extracted impale in the past 8 seconds", "if you have extracted impale lately")
rw("if you've inflicted a damaging ailment in the past 8 seconds", "if you have inflicted a damaging ailment lately")
rw("in the past eight seconds", "recently")
rw("in the past 8 seconds", "recently")
rw("in the last 8 seconds", "recently")
rw("in the last eight seconds", "recently")
rw("^•%s*", "")

-- 2. New names for things the calculator's maths already has.
-- Runic Influx: "40% less Damage taken from Hits, scaling down to 10% over 10 seconds, at which point it will then scale back up to 40%",
-- and the other way round for damage over time (keyword help). Between the two it is 25% on average; config.lua has the best and worst moment.
special["^runic influx$"] = {
	mod("DamageTakenWhenHit", "MORE", -25, { type = "Condition", varList = { "OurInfluxHigh", "OurInfluxLow" }, neg = true }), mod("DamageTakenOverTime", "MORE", -25, { type = "Condition", varList = { "OurInfluxHigh", "OurInfluxLow" }, neg = true }),
	mod("DamageTakenWhenHit", "MORE", -40, { type = "Condition", var = "OurInfluxHigh" }), mod("DamageTakenOverTime", "MORE", -10, { type = "Condition", var = "OurInfluxHigh" }),
	mod("DamageTakenWhenHit", "MORE", -10, { type = "Condition", var = "OurInfluxLow" }), mod("DamageTakenOverTime", "MORE", -40, { type = "Condition", var = "OurInfluxLow" }),
}
-- Impale: the calculator's is Path of Exile 1's, and switched off. 1.0's stores 30% of a Hit and gives it to a later Attack Hit of another skill:
-- tools/eng_patch.py counts it from OurImpales, ImpaleEffect and OurExtractShare (27 Dec 2026). How many an enemy can hold moves no figure.
names["impale magnitude"] = "ImpaleEffect"
none("ImpaleStacksMax")
special["^hits with this weapon impale (%d+) times$"] = function(num) return { mod("OurImpales", "BASE", num, nil, ModFlag.Attack, { type = "Condition", var = "{Hand}Attack" }) } end
special["^hits with this weapon impale frozen enemies (%d+) times$"] = function(num) return { mod("OurImpales", "BASE", num, nil, ModFlag.Attack, { type = "Condition", var = "{Hand}Attack" }, { type = "ActorCondition", actor = "enemy", var = "Frozen" }) } end
special["^treat cold damage as though it was physical for determining impale magnitude$"] = { flag("OurColdImpales") }
special["^critical hits impale$"] = { mod("OurImpalesOnCrit", "BASE", 1) }
special["^impales inflicted are spectral$"] = { flag("OurSpectralImpales") }
special["^(%d+)%% increased impale magnitude per impale you have extracted in the past %d+ seconds, up to (%d+)%%$"] = function(num, _, most) return { mod("ImpaleEffect", "INC", num, { type = "Multiplier", var = "OurImpalesExtracted", limit = tonumber(most), limitTotal = true }) } end
special["^(%d+)%% increased impale magnitude per necrotic poison on target, up to a maximum of (%d+)%%$"] = function(num, _, most) return { mod("ImpaleEffect", "INC", num, { type = "Multiplier", var = "OurNecroticPoisons", limit = tonumber(most), limitTotal = true }) } end
names["magnitude of impale"] = "ImpaleEffect"
names["maximum impales on targets"] = "ImpaleStacksMax"
names["surpassing chance to pierce an enemy"] = "PierceChance"
names["chance to pierce an enemy"] = "PierceChance"
names["surpassing chance to fire an additional projectile"] = "SurpassingProjectileChance"
names["chance to fire an additional projectile"] = "SurpassingProjectileChance"
names["to chain"] = "ChainChance"
names["additional chance to chain"] = "ChainChance"
names["reservation efficiency of non-minion skills"] = { "ReservationEfficiency", tag = { type = "SkillType", skillType = SkillType.Minion, neg = true } }
names["mana cost efficiency of channelling skills"] = { "ManaCostEfficiency", tag = { type = "SkillType", skillType = SkillType.Channel } }
names["mana cost efficiency of spells"] = { "ManaCostEfficiency", tag = { type = "SkillType", skillType = SkillType.Spell } }
names["mana cost efficiency of skills used by totems"] = { "ManaCostEfficiency", keywordFlags = KeywordFlag.Totem }
names["cost efficiency of skills used by totems"] = { "CostEfficiency", keywordFlags = KeywordFlag.Totem }
names["ballista totem limit"] = { "ActiveBallistaLimit", tag = { type = "SkillType", skillType = SkillType.TotemsAreBallistae } }
names["maximum number of summoned totems which cast spells"] = { "ActiveTotemLimit", tag = { type = "SkillType", skillType = SkillType.Spell } }
names["maximum number of summoned totems which use melee attacks"] = { "ActiveTotemLimit", tag = { type = "SkillType", skillType = SkillType.Melee } }
names["skill effect duration for plant skills"] = { "Duration", tag = { type = "SkillType", skillType = SkillType.Plant } }
names["attack area of effect"] = { "AreaOfEffect", flags = ModFlag.Attack }
names["electrocution duration"] = "EnemyElectrocuteDuration"
names["chance to poison"] = "PoisonChance"
names["chance to inflict bleeding"] = "BleedChance"
names["physical damage prevented recouped as life"] = "PhysicalLifeRecoup"
names["damage taken during effect recouped as life"] = "LifeRecoup"
names["damage of enemies hitting you to be unlucky"] = none("EnemyDamageUnluckyChance")

-- 3. New 1.0 conditions. Each one is a switch in the settings panel (tools/eng_words/config.lua), off until the
--    player says so, exactly as the calculator does for its own conditions.
local function cond(var) return { tag = { type = "Condition", var = var } } end
local function enemy(var) return { tag = { type = "ActorCondition", actor = "enemy", var = var } } end
tags["with ambushing skills"] = cond("Ambushing")
tags["if you have extracted impale lately"] = cond("OurExtractedImpale")
tags["if you have inflicted a damaging ailment lately"] = cond("OurInflictedAilment")
tags["with ambushing attacks"] = cond("Ambushing")
tags["with ambushing hits"] = cond("Ambushing")
tags["while parrying"] = cond("Parrying")
tags["while blocking"] = cond("Blocking")
tags["while sprinting"] = cond("Sprinting")
tags["while affected by an archon buff"] = cond("AffectedByArchon")
tags["while you have an archon buff"] = cond("AffectedByArchon")
tags["if you have collected a remnant recently"] = cond("CollectedRemnantRecently")
tags["if you've collected a remnant recently"] = cond("CollectedRemnantRecently")
tags["if you've collected a cold infusion recently"] = cond("CollectedColdInfusionRecently")
tags["if you've collected a fire infusion recently"] = cond("CollectedFireInfusionRecently")
tags["if you've collected a lightning infusion recently"] = cond("CollectedLightningInfusionRecently")
tags["if you've reloaded recently"] = cond("ReloadedRecently")
tags["if you've used a charm recently"] = cond("UsedCharmRecently")
tags["if you have used a charm recently"] = cond("UsedCharmRecently")
tags["while there are no enemies within 3m"] = cond("NoEnemyWithin3m")
tags["against high alert enemies"] = enemy("HighAlert")
tags["against enemies on high alert"] = enemy("HighAlert")
tags["against undead enemies"] = enemy("Undead")
tags["against undead"] = enemy("Undead")
tags["against demons"] = enemy("Demon")
tags["against constructs"] = enemy("Construct")
tags["against beasts"] = enemy("Beast")
tags["on beasts"] = enemy("Beast")
tags["against frozen targets"] = enemy("Frozen")
tags["on targets within 2 metres"] = { tag = { type = "Condition", var = "AtCloseRange" } }
tags["per enemy within 2 metres"] = { tag = { type = "Multiplier", var = "NearbyEnemies" } }
tags["per different warcry used recently"] = { tag = { type = "Multiplier", var = "WarcryUsedRecently" } }
tags["per different spell cast recently"] = { tag = { type = "Multiplier", var = "DifferentSpellsCastRecently" } }
-- (only as many of them as are Empowered: with Fist of War a share of your Slams is, and the condition is on for all of them. the calculator does the same with "Empowered Attacks deal ..."; CalcOffence, tools/eng_patch.py)
tags["with empowered attacks"] = { flags = ModFlag.Attack, tagList = { { type = "Condition", var = "Empowered" }, { type = "Multiplier", var = "OurEmpoweredShare", div = 100, ourExact = true } } }
tags["during empowered attacks"] = { flags = ModFlag.Attack, tag = { type = "Condition", var = "Empowered" } }
-- (the game marks ten skills as Shield Skills; until 25 Dec 2026 this counted for every skill while a shield was worn)
tags["with shield skills"] = { tag = { type = "SkillType", skillType = SkillType.ShieldSkill } }
tags["per enemy killed recently, up to (%d+)%%"] = function(num) return { tag = { type = "Multiplier", var = "EnemyKilledRecently", limit = num, limitTotal = true } } end
tags["per enemy you've pinned recently, up to (%d+)%%"] = function(num) return { tag = { type = "Multiplier", var = "EnemyPinnedRecently", limit = num, limitTotal = true } } end
tags["for each enemy you've pinned recently, up to (%d+)%%"] = function(num) return { tag = { type = "Multiplier", var = "EnemyPinnedRecently", limit = num, limitTotal = true } } end
tags["per enemy you've frozen recently, up to (%d+)%%"] = function(num) return { tag = { type = "Multiplier", var = "EnemyFrozenRecently", limit = num, limitTotal = true } } end
tags["per enemy you've frozen in the [lp]ast 8 seconds, up to (%d+)%%"] = tags["per enemy you've frozen recently, up to (%d+)%%"]      -- (the calculator's own words for it ask another number of their own, 1 Jan 2027: one setting for both)
tags["per enemy you've ignited recently, up to (%d+)%%"] = function(num) return { tag = { type = "Multiplier", var = "EnemyIgnitedRecently", limit = num, limitTotal = true } } end
tags["per blinded enemy in your presence"] = { tag = { type = "Multiplier", var = "BlindedEnemyInPresence" } }
tags["per impale on target"] = { tag = { type = "Multiplier", var = "ImpaleStacks", actor = "enemy" } }

-- 4. Whole lines with a meaning the calculator's maths can use.
-- (Aftershock chances: the calculator reads and counts them itself since 0.28; eng_patch.py keeps them off totems and triggered slams)
-- Hazards rearming: the calculator adds this up itself (HazardRearmChance), it only lacked the 1.0 wording
special["^hazards have (%d+)%% surpassing chance to rearm$"] = function(num) return { mod("HazardRearmChance", "BASE", num, { type = "SkillType", skillType = SkillType.Hazard }) } end
-- 1.0 wordings of lines the calculator reads under their old or other words (25 Dec 2026): Rathpith Globe's damage (its critical hit line was
-- read), and the essence line "60% increased effect of Socketed Items", now "... Socketed Augment Items"
special["^non%-channelling skills deal (%d+)%% increased spell damage per (%d+) maximum life$"] = function(num, _, div)
	return { mod("Damage", "INC", num, nil, ModFlag.Spell, 0, { type = "SkillType", skillType = SkillType.Channel, neg = true }, { type = "PerStat", stat = "Life", div = tonumber(div) }) }
end
names["effect of socketed items"] = "SocketedAugmentItemEffect"
-- Executioner (the game's keyword help): "100% increased Damage with Hits against Enemies that are on Low Life"
-- Pain Attunement: once hit on low life it lasts 8 seconds, so it is up when you were hit Recently
special["^deal (%d+)%% more damage for 8 seconds when you are hit by an enemy when on low life$"] = function(num)
	return { mod("Damage", "MORE", num, { type = "Condition", var = "LowLife" }, { type = "Condition", var = "BeenHitRecently" }) }
end
special["^you have executioner$"] = { mod("Damage", "INC", 100, nil, ModFlag.Hit, 0, { type = "ActorCondition", actor = "enemy", var = "LowLife" }) }
-- Blackflame: Withered is 5% a stack, up to 10 ("Withered applies 5% increased Damage Over Time Taken")
special["^withered you inflict also increases fire h?i?t? ?damage taken$"] = { mod("EnemyModifier", "LIST", { mod = mod("FireDamageTaken", "INC", 5, nil, ModFlag.Hit, 0, { type = "Multiplier", var = "WitheredStack", limit = 10 }) }) }
-- Effigy of Cruelty: the switch and the number of stacks are the calculator's own
special["^critical hits with spells apply (%d+) stacks of critical weakness$"] = { flag("ApplyCriticalWeakness") }
special["^parrying applies (%d+) stacks of critical weakness$"] = { flag("ApplyCriticalWeakness") }
special["^damage of enemies hitting you is unlucky$"] = { flag(none("EnemyDamageUnlucky")) }
special["^you deal no damage over time$"] = { flag(none("DealNoDoT")) }

-- 5. New 1.0 mechanics the calculator's maths has nothing for yet. Read into plainly named modifiers that change no number.
names["slow magnitude"] = none("SlowMagnitude")
names["magnitude of daze"] = none("DazeMagnitude")
names["daze duration"] = none("DazeDuration")
names["to maim"] = none("MaimChance")
names["to hinder enemies"] = none("HinderChance")
names["hinder duration"] = none("HinderDuration")
names["pin duration"] = none("PinDuration")
names["to crush"] = none("CrushChance")
names["to fork"] = none("ForkChance")
-- (the Infusions a build can hold and for how long are said on the page: headless.lua OurInfusions, 27 Dec 2026)
names["elemental infusion duration"] = "InfusionDuration"
names["archon buff duration"] = none("ArchonDuration")
names["effect of archon buffs on you"] = "ArchonEffect"               -- (counted since 25 Dec 2026: eng_patch.py, CalcPerform)
names["armour break duration"] = none("ArmourBreakDuration")
names["glory generation"] = none("GloryGeneration")
names["glory generation for banner skills"] = { none("GloryGeneration"), tag = { type = "SkillType", skillType = SkillType.Banner } }
names["speed of recoup effects"] = none("RecoupSpeed")
names["shade duration"] = none("ShadeDuration")
names["shade limit"] = none("ShadeLimit")
names["jagged ground duration"] = none("JaggedGroundDuration")
names["decay inflicted"] = none("DecayEffect")
names["chance to create an additional remnant"] = none("RemnantChance")
names["to create an additional remnant"] = none("RemnantChance")
names["sand disk travel distance"] = none("SandDiskDistance")
names["totem placement range"] = none("TotemPlacementRange")
names["maximum cold infusions"] = "ColdInfusionMax"
names["maximum fire infusions"] = "FireInfusionMax"
names["maximum lightning infusions"] = "LightningInfusionMax"
names["maximum number of elemental infusions"] = "InfusionMax"
names["to build an additional combo"] = none("ExtraComboChance")
names["movement speed penalty from using skills while moving"] = none("SkillMovementPenalty")
names["movement speed penalty from using skills"] = none("SkillMovementPenalty")
names["movement speed penalty while blocking"] = none("BlockMovementPenalty")
names["movement speed penalty while readied"] = none("ReadyMovementPenalty")
names["projectile range"] = none("ProjectileRange")
names["fishing line strength"] = none("FishingLineStrength")
names["fishing pool consumption"] = none("FishingPoolConsumption")
names["fishing range"] = none("FishingRange")
names["quantity of fish caught"] = none("FishQuantity")
names["rarity of fish caught"] = none("FishRarity")
names["quantity of gold dropped by slain enemies"] = none("GoldQuantity")
names["effect of bonuses gained from socketed jewel"] = "SocketedJewelEffect"      -- (counted by the calculator: "no maths" told the player a lie, 27 Dec 2026)
special["^remnants can be collected from (%d+)%% further away$"] = function(num) return { mod(none("RemnantPickupRange"), "INC", num) } end
special["^traps have (%d+)%% surpassing chance to rearm$"] = function(num) return { mod("TrapRearmChance", "BASE", num) } end
special["^(%d+)%% surpassing chance to create an additional fissure$"] = function(num) return { mod(none("ExtraFissureChance"), "BASE", num) } end
special["^(%d+)%% surpassing chance for fissures to branch an additional time$"] = function(num) return { mod(none("FissureBranchChance"), "BASE", num) } end
special["^extract an additional impale on hit$"] = { mod("ExtraImpaleExtractChance", "BASE", 100) }      -- (Maligaro's Perfection, a limb: new in the game's list of 1 Jan 2027)
special["^(%d+)%% surpassing chance to extract an additional impale$"] = function(num) return { mod("ExtraImpaleExtractChance", "BASE", num) } end
special["^(%d+)%% surpassing chance to gain a puppet master stack whenever you use a command skill$"] = function(num) return { mod("PuppetMasterStackChance", "BASE", num) } end      -- (what the stacks do: config.lua, 27 Dec 2026)
special["^shades have (%d+)%% increased maximum life$"] = function(num) return { mod(none("ShadeLife"), "INC", num) } end
-- What an Archon buff does (the game's keyword help): it counts while "Are you affected by an Archon Buff?" is on
local whileArchon = { type = "Condition", var = "AffectedByArchon" }
special["^gain elemental archon .+$"] = { flag("OurElementalArchon", whileArchon) }
special["^archon buffs have no recovery period after you lose one$"] = { flag(none("ArchonNoRecovery")) }
special["^archon recovery period expires (%d+)%% faster$"] = function(num) return { mod(none("ArchonRecoverySpeed"), "INC", num) } end
special["^archon recovery period expires (%d+)%% slower$"] = function(num) return { mod(none("ArchonRecoverySpeed"), "INC", -num) } end
special["^collect all remnants in your presence when stealth breaks$"] = { flag(none("CollectRemnantsOnStealthBreak")) }
special["^(%d+)%% chance for remnants you create to grant their effects twice$"] = function(num) return { mod(none("RemnantDoubleChance"), "BASE", num) } end
special["^(%d+)%% chance for remnants you pick up to count as picking up an additional remnant$"] = function(num) return { mod(none("RemnantDoubleChance"), "BASE", num) } end
special["^every (%d+) seconds, consume a corpse in your presence to gain (%d+) defiler$"] = function(num, _, n) return { mod(none("DefilerGain"), "BASE", tonumber(n)) } end
special["^create (%a+) infusion remnants instead of (%a+)$"] = function(_, a, b) return { flag(none("Create" .. a:gsub("^%l", string.upper) .. "InfusionInsteadOf" .. b:gsub("^%l", string.upper))) } end
special["^blind you inflict with hits against enemies is also applied to you$"] = { flag(none("BlindAlsoAppliedToYou")) }
special["^strikes deal splash damage$"] = { flag(none("StrikesSplash")) }
special["^defend with (%d+)%% of armour against critical hits$"] = function(num) return { mod(none("ArmourDefenceVsCrits"), "MAX", num - 100) } end
special["^equipment has no attribute requirements$"] = { mod("GlobalItemAttributeRequirements", "MORE", -100) }   -- The Vertex, its equipment version (23 Dec 2026)
special["^ignore attribute requirements to equip gloves$"] = { flag("IgnoreGloveAttributeRequirements") }      -- Way of the Stonefist (eng_patch.py reads it in CalcPerform, 26 Dec 2026)



-- 5b. Second batch (12 Dec 2026): the next most used lines, and whole families.
-- Rewrites: "X also grant Y" / "Empowered Attacks gain Y" are Y with a condition the calculator (or we) already have.
rw("^archon buffs also grant (.+)$", "%1 while affected by an archon buff")
rw("^empowered attacks have (.+)$", "%1 with empowered attacks")
rw("^empowered attacks (.+)$", "%1 with empowered attacks")
rw("^boosted skills have (.+)$", "%1 with boosted skills")
rw("^boosted skills deal (.+)$", "%1 with boosted skills")
rw("^sword skills have (%d+)%% increased area of effect per enemy killed recently, up to a maximum of (%d+)%%$", "%1%% increased area of effect with swords per enemy killed recently, up to %2%%")
rw("^skills which throw traps have %+(%d+) cooldown uses?$", "trap skills have +%1 cooldown use")
rw("^non%-instant skills with cooldowns have %+(%d+) cooldown uses?$", "+%1 cooldown use for non-instant skills")
rw("^sealed skills have (%d+)%% increased seal gain frequency$", "%1%% increased seal gain frequency")
rw("^impales inflicted on targets pinned by you have (%d+)%% increased magnitude$", "%1%% increased impale magnitude against pinned enemies")
rw("^enemies standing on ([^i]%a+) ground take (%d+)%% increased (%a+) damage$", "enemies on %1 ground take %2%% increased %3 damage")
rw("^(%d+)%% of damage taken during effect recouped as life$", "%1%% of damage taken recouped as life")
rw("^grants onslaught during effect$", "you have onslaught")
rw("^(%d+)%% increased (.+) per enemy killed recently, up to a maximum of (%d+)%%$", "%1%% increased %2 per enemy killed recently, up to %3%%")
rw("^(%d+)%% increased attack speed per (%d+) dexterity, up to a maximum of (%d+)%%$", "%1%% increased attack speed per %2 dexterity, up to %3%%")
names["seal gain frequency"] = "SealGainFrequency"
names["two additional projectiles"] = "TwoAdditionalProjectilesChance"
names["to fire two additional projectiles"] = "TwoAdditionalProjectilesChance"
names["maximum impales"] = "ImpaleStacksMax"
tags["with boosted skills"] = { tag = { type = "Condition", var = "AncestrallyBoosted" } }
tags["against pinned enemies"] = enemy("Pinned")
tags["per (%d+) dexterity, up to (%d+)%%"] = function(num, _, lim) return { tag = { type = "PerStat", stat = "Dex", div = num, limit = tonumber(lim), limitTotal = true } } end
tags["for non%-instant skills"] = { tag = { type = "SkillType", skillType = SkillType.Instant, neg = true } }
pre["^trap skills have "] = { tag = { type = "SkillType", skillType = SkillType.Trapped } }
special["^projectile attacks have a (%d+)%% chance to fire two additional projectiles while moving$"] = function(num)
	return { mod("TwoAdditionalProjectilesChance", "BASE", num, nil, bor(ModFlag.Attack, ModFlag.Projectile), 0, { type = "Condition", var = "Moving" }) }
end
special["^(%d+)%% chance for attacks to maim on hit against (%a+) enemies$"] = function(num) return { mod(none("MaimChance"), "BASE", num) } end
special["^you can apply %+(%d+) maximum impales on targets$"] = function(num) return { mod("ImpaleStacksMax", "BASE", num) } end
special["^debuffs you inflict have (%d+)%% increased slow magnitude$"] = function(num) return { mod(none("SlowMagnitude"), "INC", num) } end
special["^debuffs inflicted by hazards have (%d+)%% increased slow magnitude$"] = function(num) return { mod(none("SlowMagnitude"), "INC", num, { type = "SkillType", skillType = SkillType.Hazard }) } end
special["^enemies on (%a+) ground take (%d+)%% increased (%a+) damage$"] = function(_, ground, num, kind)
	return { mod("EnemyModifier", "LIST", { mod = mod(kind:gsub("^%l", string.upper) .. "DamageTaken", "INC", tonumber(num), { type = "Condition", var = "On" .. ground:gsub("^%l", string.upper) .. "Ground" }) }) }
end
special["^recover (%d+)%% of maximum (%a+) on killing a (%a+) enemy$"] = function(num, _, what) return { mod(none("RecoverOnKill"), "BASE", num) } end
special["^recover (%d+)%% of maximum mana on kill against enemies affected by necrotic poison$"] = function(num) return { mod(none("RecoverOnKill"), "BASE", num) } end

-- Charms and flasks: when they are used, and what they do once, change no number the calculator adds up. What they grant while
-- active the calculator already applies (its charm buffs), so only the trigger and one-off lines are read as no-maths here.
special["^used when (.+)$"] = { flag(none("CharmTrigger")) }
special["^this flask cannot be used but applies its effect constantly$"] = { flag(none("FlaskAlwaysActive")) }
special["^effect is not removed when unreserved (%a+) is filled$"] = { flag(none("FlaskEffectNotRemoved")) }
special["^energy shield recharge starts on use$"] = { flag(none("CharmESRecharge")) }
special["^grants a (%a+) charge on use$"] = { flag(none("CharmGrantsCharge")) }
special["^grants up to your maximum rage on use$"] = { flag(none("CharmGrantsRage")) }
special["^recover (%d+) (%a+) when used$"] = function(num) return { mod(none("CharmRecover"), "BASE", num) } end
special["^also grants (%d+) guard$"] = function(num) return { mod(none("CharmGuard"), "BASE", num) } end
special["^possessed by spirit of the (%a+) for (%d+) seconds on use$"] = { flag(none("CharmPossessed")) }
special["^(%d+)%% chance to gain a charge when you kill an enemy$"] = function(num) return { mod(none("FlaskChargeOnKill"), "BASE", num) } end
special["^gain (%d+) rage when hit by an enemy during effect$"] = function(num) return { mod(none("RageWhenHit"), "BASE", num) } end
special["^creates ignited ground for (%d+) seconds when used.*$"] = { flag(none("CharmIgnitedGround")) }

-- Ascendancy and notable lines whose mechanic the calculator's maths has nothing for (each read as what it is, no number).
-- Never a half sentence here: the calculator reads a line it cannot read joined with the next one(s), and a rule matching the
-- first half alone would stop that.
local noMathsLines = {
	"^sinister jewel socket$", 
	"^•%s*%a+ trap: %+(%d+)%% surpassing chance to rearm$", 
	"^•%s*%d+ %a+ ?%a* sockets?$", 
	"^withered you inflict also increases chaos hit damage taken$",
	
	"^sword skills used from ready stance have (%d+)%% chance to be echoed$", "^plants have a (%d+)%% chance to immediately overgrow$",
	"^recover (%d+)%% of maximum life and mana when you use a warcry$", "^hits taken while sprinting only cause (%d+)%% heavy stun buildup$",
	"^movement speed bonus from sprinting is halved$", "^no charge requirement for placing totems$", 
	"^adapt to the highest elemental damage type of each hit you take$",
	"^adaptations have a duration of (%d+) seconds$",
	"^electrocute you inflict with hazards can be consumed an additional time$", "^freeze you inflict with hazards can be consumed an additional time$",
	"^enemies your undead minions critically hit have (%d+)%% reduced life regeneration rate for (%d+) seconds$",
	"^grants skill: .+$", "^grants thaumaturgical dynamism$", "^grants sands of time$", "^select a clever trick learned in your youth$",
	"^choose a culture from which to learn and unlock passive benefits$", "^select a skill learned from your time with a warband$",
	"^select a warband to reveal new passive skills$", "^enables a set of passives associated with the selected skill$", "^select 1 free weapon mastery for each weapon set$",
	"^totems' action speed cannot be modified to below base value$", 
	"^when you gain combo, gain an additional combo$", "^you can have two companions of different types$", "^•%s*base unarmed physical damage replaced with damage based on their skill level$",
	"^lose a mountain's teaching when you are hit, or when you use or sustain an attack that benefits from mountain's teachings$",
	"^(%d+)%% surpassing chance per enemy power to gain mountain's teachings on immobilising an enemy, up to a maximum of (%d+)$",
	"^each arrow fired is a crescendo, splinter, reversing, diamond, covetous, or blunt arrow$", "^when you kill a rare monster, you gain its modifiers for (%d+) seconds$",
	"^gain (%d+) druidic prowess for every (%d+) total rage spent$", "^break armour equal to (%d+)%% of (%a+) damage dealt$", "^minions break armour equal to (%d+)%% of (%a+) damage dealt$",
	"^critical hits break (%d+)%% increased armour$", "^(%d+)%% increased armour break duration$", "^(%d+)%% reduced armour break taken$",
	"^cascadable spells have (%d+)%% chance to echo$", "^echoed spells have (%d+)%% increased area of effect$",
	"^final echo of cascadable spells also cascades to either side of the targeted area along a random axis$",
	"^the next attack you use within (%d+) seconds after heavy stunning a rare or unique enemy is ancestrally boosted$",
	"^unique tamed beasts .+$", "^can have up to one unique tamed beast summoned$", "^tame beast can capture unique beasts$",
	"^when you become honourbound, gain a random non%-damaging shrine buff for (%d+) seconds$", "^skills can build and retain combo regardless of weapon set$",
	"^skills lose combo (%d+)%% slower$", "^gain combo from all attack hits$", "^skills which create fissures have (%d+)%% increased duration$",
	"^fissures branch an additional time$", "^martial weapons have (%d+)%% reduced attribute requirements$", "^reveal weaknesses against rare and unique enemies$",
	"^life flasks applied to you grant guard for (%d+) seconds equal to (%d+)%% of the life recovery they apply$", "^minions' strikes have melee splash$",
	"^knocks back enemies on hit$", "^lose all tailwind when hit$", "^gain tailwind on critical hit, no more than once per second$",
	"^enemies chilled by your hits can be shattered as though frozen$", "^you cannot be electrocuted$", "^grant elemental archon to your minions for (%d+) seconds when they revive$", "^(%d+)%% chance to gain nature's archon .+$",
	"^gain a power charge when you consume an elemental infusion$", "^(%d+)%% chance when you gain an? (%a+) charge to gain an additional (%a+) charge$",
	"^gain (%a+) charges instead of (%a+) charges$", "^if you would gain a charge, allies in your presence gain that charge instead$",
	"^skills have (%d+)%% chance to not remove .+$", "^gain (%d+) rage when .+$", "^gain (%d+) rage$",
	"^lose (%d+)%% of maximum life and energy shield when you use a chaos skill$", "^gain onslaught for (%d+) seconds on killing blow with boosted skills$",
	"^minions gain (%d+)%% increased movement speed if they have dealt a critical hit recently$",
	"^%-([%d%.]+) seconds to current energy shield recharge delay per combo expended when using skills$",
	"^(%d+)%% chance per ailment on enemies you kill to gain a cooldown use of your traps$",
	"^deal (%d+)%% more damage for (%d+) seconds when you are hit by an enemy when on low life$",
	"^(%d+)%% reduced duration of (%a+) inflicted on you while you have a totem$", "^(%d+)%% [ir][ne][cd][ru][ec][ae]s?e?d? movement speed penalty .+$",
	"^(%d+)%% increased duration of each puppet master stack$", "^(%d+)%% faster start of inherent rage loss$",
	"^(%d+) seconds after being damaged by an enemy hit, take damage equal to (%d+)%% of that hit's damage$",
	"^(%d+)%% increased critical damage bonus after (%d+) metres$", 
	"^(%d+)%% reduced projectile range$", "^(%d+)%% increased projectile range$", 
	
	"^repeatable spells have (%d+)%% chance to repeat an additional time$",
	"^repeatable attacks have (%d+)%% chance to repeat an additional time$", "^removes (%d+)%% of (%a+) recovered from (%a+) when used$",
	"^%+(%d+) maximum rage if you've used a skill that requires glory in the past (%d+) seconds$",
	"^(%d+)%% of chaos damage you prevent when hit recouped as life and mana during effect$",
}
for _, p in ipairs(noMathsLines) do
	special[p] = { flag(none("NotInCalcMaths")) }
end


-- 5c. Third batch (12 Dec 2026). Passives written over several lines, whole: the calculator's tree joins a line it cannot read with
--     the next ones until the whole reads, so each rule here is the full joined text (never a first half).
local function whole(p) special[p] = { flag(none("NotInCalcMaths")) } end
special["^gloves you equip have their base type transformed to fists of stone while equipped, and their explicit modifiers are transformed into more powerful related modifiers$"] = { flag("OurStonefist") }      -- (stonefist.lua, 31 Dec 2026)
whole("^traps triggered by breaking stealth gain bonuses based on order triggered: first trap: %+%d+%% surpassing chance to rearm second trap: %+%d+%% surpassing chance to rearm third trap: %+%d+%% surpassing chance to rearm$")
whole("^bolts fired by crossbow attacks have %d+%% chance to not expend ammunition if you've reloaded recently$")
whole("^arrows gain critical damage bonus as they travel farther, up to %d+%% increased critical damage bonus after %d+ metres$")
whole("^dodging can expend up to %d+ owl feathers, granting primal bounty %d+%% more empowerment effect per additional feather expended$")
whole("^gain immunity to an elemental ailment if you have more socketed support gems of one colour than any other: red: ignite green: shock blue: chill$")
-- (Hollow Palm Technique is not here: the calculator reads its five lines joined and counts them; two rules of ours stood in its way, 25 Dec 2026)
whole("^can tattoo runes onto your body, gaining additional rune%-only sockets: %d+ helmet sockets? %d+ body armour sockets? %d+ gloves sockets? %d+ boots sockets?$")
whole("^chance is doubled against undead and demons$")                       -- the last line of three; the first two read
whole("^you infiltrated the forges of kalguur, and returned with the secrets of runeforging:$") -- a heading the calculator keeps on its own
whole("^chosen skill has %d+%% increased runic ward cost efficiency and no reservation$")
whole("^chosen skill has %d+%% increased runic ward cost efficiency and no base reservation$")
-- which skill was chosen is told by eng_engine.py and engine_host.js (FORGE), from the option taken: neither its own copy nor the one the
-- guide lists with supports holds Spirit then (26 Dec 2026: Remnants of Kalguur held its 30 twice)
special["^gain (%d+) valour .+$"] = function() return { flag("OurGainsValour") } end      -- (headless.lua shows the Valour setting then)
special["^([%a%s]+) has no base reservation$"] = function(_, name) return { mod("SkillData", "LIST", { key = "spiritReservationFlat", value = 0 }, { type = "SkillName", skillName = name }) } end

-- New 1.0 skills a passive or item grants that the calculator's skill data does not have yet: the calculator's own "grants skill:" rule gives
-- nothing for them, so they are read as what they are.
rw("^grants skill: (.+)$", "skill pob does not have: %1")
whole("^skill pob does not have: .+$")
rw("^grants effect of (.+) shrine$", "shrine effect: %1")
whole("^shrine effect: .+$")

-- With maths.
special["^lightning skills chain %+(%d+) times$"] = function(num) return { mod("ChainCountMax", "BASE", num, nil, 0, KeywordFlag.Lightning) } end
special["^(%d+)%% chance for damage of enemies hitting you to be unlucky$"] = function(num) return { mod(none("EnemyDamageUnluckyChance"), "BASE", num) } end

-- Read, no number: what the calculator's maths has nothing for.
for _, p in ipairs({
	"^attack hits aggravate any bleeding on targets which is older than %d+ seconds$", "^banner buffs linger on you for %d+ seconds after you leave the area$",
	"^bear spirit gains embrace of the wild$", "^bone spells remove %d+ defiler if able to gain %d+%% increased critical hit chance$",
	"^break enemy concentration on hit equal to %d+%% of damage dealt$", "^can only use a normal body armour$",
	"^central projectile of owl feather%-empowered skills leaves a trail of soaring ground$",
	"^decimating strike$",
	"^defend with %d+%% of armour against projectile attacks$", "^enemies are intimidated for %d+ seconds when you immobilise them$",
	"^enemies are maimed for %d+ seconds after becoming unpinned$", "^enemies have maximum concentration equal to %d+%% of their maximum life$",
	"^enemies near enemies you mark are blinded$", "^enemies regain %d+%% of concentration every second if they haven't lost concentration in the past %d+ seconds$",
	"^enemies you heavy stun while shapeshifted are intimidated for %d+ seconds$", "^expend all vivid wisps to trigger vivid stampede when you attack$",
	"^expend an owl feather when you dodge to trigger primal bounty$", "^exposure you inflict does not expire on enemies affected by an elemental ailment$",
	"^generate %d+ glory when you kill an enemy$", "^hit damage is taken from mana before life if your current mana is higher than your current life$",
	"^ignites you cause are reflected back to you$", "^increases and reductions to magnitude of bleeding also apply to blood ground damage over time$",
	"^intimidate enemies in your presence on kill$", "^life flask effects do not queue$", "^offerings have %d+%% increased maximum life$",
	"^overgrow allied plants in your presence when you use a flask$", "^parried debuff lasts for an additional %+%d+ seconds?$",
	"^pinned enemies cannot perform actions$", "^recover %d+%% of maximum life when one of your minions is revived$",
	"^recover %d+%% of maximum life when you create an offering$", "^remnants you create reappear once, %d+ seconds after being collected$",
	"^remove poison on you when you use a life flask$", "^remove all damaging ailments on you when you place a banner$",
	"^sacrificing energy shield does not interrupt recharge$", "^skills that consume darkness count as consuming %d+%% increased amount of darkness$",
	"^skills which require glory generate %d+ glory every %d+ seconds$", "^slam skills you use yourself have %d+%% increased aftershock area of effect$",
	"^totems die %d+ seconds after their life is reduced to 0$", "^unique bosses drop prospero's coins when slain$", "^unlocks: .+$",
	"^vivid stags leap towards enemies$", "^warcries do not expend their cooldown when used$",
	"^when you have both champion of sarn and champion of theopolis become a master of the arena for %d+ seconds instead$",
	"^you can equip up to %d+ prospero's coins$",
	"^your blood ground applies blood fever on enemies, causing them to gain %d+%% of their maximum life as corrupted blood per second$",
	"^your companions use your life flasks when reaching low life$", "^your hits are crushing blows$", "^your shades are spectral$",
	"^your strikes are vampirically boosted once every %d+ seconds$", "^your next strike skill is vampirically boosted after using a life flask$",
	"^%-?%d+ seconds? to energy shield recharge delay when you enter stealth$",
	"^%d+%% increased blind effect per darkness spent in the last %d+ seconds up to %d+%%$",
	"^%d+%% increased chaos damage per darkness spent in the last %d+ seconds up to %d+%%$",
	"^%d+%% chance to wither on hit for %d+ seconds per necrotic poison on targets$", "^%d+%% chance to wither on hit for %d+ seconds with ambushing dagger skills$",
	"^%d+%% increased spell damage for each different non%-instant attack you've used in the past %d+ seconds$",
	"^%d+%% increased damage with shades$", "^%d+%% increased magnitude of curses you inflict on targets per impale on them up to %d+%%$",
	"^%d+%% more area of effect of ground surfaces you create$", "^%d+%% of damage from hits is taken from your nearest shade's life before you$",
	"^%d+%% of damage taken from deflected hits recouped as life$",
	"^%d+%% reduced life regeneration rate of targets per impale you have extracted from them in the past %d+ seconds$",
	"^%d+%% increased flask charges gained on kill from high alert enemies$",
	"^%d+%% surpassing chance per monster power for freeze you inflict to be consumable %+%d+ times? before being removed$",
	"^%d+%% of physical damage prevented recouped as energy shield per monster power$", "^%d+%% chance to knock back bleeding enemies with hits$",
	"^%d+%% less knockback distance for blocked hits$", "^banners also grant %+%d+%% to all elemental resistances for affected targets$",
	"^dagger skills have %d+%% chance to double number of projectiles fired$",
	"^gain %d+ satiated each second while standing on blood ground$",
	"^gain champion of %a+ for %d+ seconds when you enter a %a+ stance$", "^gain onslaught when you use a flask$", "^gain owl feathers %d+%% faster$",
	"^gain a primal owl feather every %d+ seconds, up to a maximum of %d+$", "^gain a vivid wisp for every %d+ metres you move, up to a maximum of %d+$",
	"^gain a stack of jade every second$", "^minions revive %d+%% faster if all your minions are companions$",
	"^sacrifice %d+%% of maximum energy shield when you cast a spell$", "^skills gain %d+ glory when you use a boosted skill$",
	"^you have onslaught while at maximum satiated$", "^you have stolen sight while a blinded enemy is in your presence$",
	"^projectiles have %d+%% chance for an additional projectile when forking$", "^%d+%% chance to gain a power charge on critical hit$",
	"^%d+%% more recovery if used while on low mana$", "^your heavy stun buildup empties %d+%% faster$",
	"^%d+%% chance to intimidate enemies for %d+ seconds on hit$", "^%d+%% chance to aggravate bleeding on hit$",
	"^%d+%% of your base life regeneration is granted to allies in your presence$",
	"^enemies in your presence have additional power equal to their gruelling madness$",
	"^gain guard equal to %d+%% of missing energy shield for %d+ seconds when you dodge roll$", "^gain an additional charge when you gain a charge$",
	"^aggravating any bleeding with this weapon also aggravates all ignites on the target$",
	"^blocking damage poisons the enemy as though dealing %d+ base chaos damage$", "^divine flight$", "^hits with this weapon inflict %d+ gruelling madness$",
	"^inflicts a random curse on you when your totems die, ignoring curse limit$", "^maximum amount of guard is based on maximum energy shield instead$",
	"^the bodach haunts your presence$", "^%+%d+ seconds? to summon skeleton cooldown$", "^%+%d+ to buried blade limit$",
	"^%+%d+ life per %d+%% increased rarity of items found$",
}) do whole(p) end


-- 5d. Fourth batch (12 Dec 2026): the long tail no build of ours takes yet, so the app reads what a player might pick.
-- Two-line sentences and headings, whole (as the calculator's tree joins them):
whole("^%d+%% chance when collecting an elemental infusion to gain an additional elemental infusion of the same type$")
whole("^%d+%% chance that if you would gain power charges, you instead gain up to your maximum number of power charges$")
whole("^ignites you inflict spread to other enemies that stay within [%d%.]+ metres for [%d%.]+ seconds$")
whole("^gain arcane surge when you shapeshift to human form after being shapeshifted for at least %d+ seconds$")
whole("^increases and reductions to mana regeneration rate also apply to amount of mana recovered by flasks$")
whole("^skills used by overgrown totems have: fissures branch an additional time strikes deal splash damage slams have %d+%% chance to cause an additional aftershock$")
whole("^traps triggered by breaking stealth grant bonuses to the skills they trigger based on order triggered: first trap: %d+%% chance for damage with hits to be lucky second trap: %d+%% chance for damage with hits to be lucky third trap: %d+%% chance for damage with hits to be lucky$")
whole("^traps triggered by breaking stealth grant bonuses to the skills they trigger based on order triggered: first trap: %d+%% increased damage second trap: %d+%% increased immobilisation buildup third trap: %d+%% increased magnitude of non%-damaging ailments$")
special["^you discovered maligaro's workshop and stole the black venom, granting: impales inflicted are spectral chaos area damage dealt when extracting impales inflicts neurotoxin$"] = { flag("OurSpectralImpales") }
whole("^you secretly entered the lord's labyrinth, taking its defences for your own: trigger dart traps when one of your hazards detonate$")

-- With maths.
special["^hits ignore physical damage reduction of pinned enemy monsters$"] = { flag("IgnoreEnemyPhysicalDamageReduction", { type = "ActorCondition", actor = "enemy", var = "Pinned" }) }
special["^projectile attacks have (%d+)%% chance to chain$"] = function(num) return { mod("ChainChance", "BASE", num, nil, bor(ModFlag.Attack, ModFlag.Projectile)) } end
special["^hits with empowered attacks impale$"] = { mod("OurImpales", "BASE", 1, nil, ModFlag.Attack, { type = "Condition", var = "Empowered" }) }
special["^(%d+)%% less effects of rage$"] = function(num) return { mod("RageEffect", "MORE", -num) } end
special["^(%d+)%% increased blind duration$"] = function(num) return { mod(none("BlindDuration"), "INC", num) } end
special["^recover (%d+) mana when you kill an enemy with a critical hit$"] = function(num) return { mod(none("ManaOnCriticalKill"), "BASE", num) } end
special["^curses you inflict have infinite duration$"] = { flag(none("InfiniteCurseDuration")) }
rw("^hits with this weapon penetrate (%d+)%% (%a+) resistance$", "attacks with this weapon penetrate %1%% %2 resistance")

-- Whole families of new 1.0 mechanics the calculator's maths has nothing for (each pattern checked against every line it reads).
for _, p in ipairs({
	"^fragment skills .+$", "^fragments have .+$", "^sand disks have .+$", "^hits from your sand disks .+$", "^tempests .+$", "^create %d+ tempests .+$",
	"^stags .+$", "^invocation skills .+$", "^invocation spells .+$", "^invoked spells .+$", "^offerings .+$",
	"^your totems .+$", "^totems regenerate .+$", "^totems only use skills .+$", "^your melee totems can be overgrown$", "^your molten fissures .+$",
	"^your warcries cause your molten fissures to aftershock$", "^molten eruptions .+$", "^consuming redblade%-forged .+$",
	"^conduit of the stormy seas .+$", "^brinerot arc .+$", "^remove .+ when you .+$", "^remove a curse .+$", "^remove corrupted blood .+$",
	"^recover %d+%% of maximum %a+ when .+$", "^recover %d+%% of maximum %a+ for each .+$", "^regenerate %d+%% of maximum life over %d+ seconds? when stunned$",
	"^when you consume a charge, trigger elemental surge .+$", "^when you create a shade .+$", "^when a banner expires, .+$",
	"^when collecting an elemental infusion, .+$", "^when you shapeshift to human form, gain .+$", "^you and your keeper of the flame .+$",
	"^%d+%% chance when a charm is used .+$", "^can instead consume %d+%% of maximum mana .+$", "^charms applied to you have .+ per empty charm slot$",
	"^base maximum nightguard is %d+$", "^%+%d+ to maximum nightguard per level$", "^nightguard reservation .+$", "^if you would lose energy shield or life from taking damage, .+$",
	"^gain %d+ killstreak .+$", "^gain %d+ reaper's touch .+$", "^gain a vivid wisp .+$", "^gain guard for %d+ seconds equal to %d+%% of damage blocked$",
	"^gain added %a+ attack damage equal to %d+%% of thrown weapon's %a+ damage$", "^gain an endurance charge when you heavy stun a rare or unique enemy$",
	"^lose %d+ defiler .+$", "^take %-?%d+ physical damage from hits while you have defiler$", "^regenerate %d+ rage per second per %d+ rage spent recently$",
	"^regenerate %d+ darkness per second$", "^darkness remnants .+$", "^skills can store up to double their maximum glory$",
	-- 1.0's Shadow resource, which ambushes spend (19 Dec 2026): the calculator 0.26 renamed the old Darkness pool of Embrace the
	-- Night to Nightguard, as the game did, so "+5 to Maximum Darkness" (A Debt to Darkness, Weapon Mastery: Malice, gear)
	-- is no longer read as that pool; the calculator has no maths for the new Darkness
	"^%+%d+ to maximum darkness$", "^gain %d+ darkness when you enter stealth$",
	"^skills gain %d+ glory .+$", "^skills have a %d+%% chance to not consume glory$", "^banners gain %d+ glory per second$",
	"^damage penetrates %d+%% elemental resistances for each time you've used a skill that requires glory .+$",
	"^take %d+%% [lm][eo][sr][se] damage over time if you.+$", "^you are unaffected by chill while dodge rolling$", "^unaffected by bleeding$",
	"^ambushing hits inflict corrupted blood .+$", "^attribute passive skills can instead grant .+$", "^blind enemies %d+ metres in front of you .+$",
	"^boosted skills have a %d+%% chance to intimidate on hit$", "^cannot inflict non%-necrotic poison .+$", "^non%-necrotic poison you inflict .+$",
	"^cold damage from hits also contributes to flammability and ignite magnitudes$", "^lightning damage from hits also contributes to flammability and ignite magnitudes$",
	"^consume all rage when shapeshifting .+$", "^culling strike against beasts .+$", "^curses on enemies pinned by you do not expire$",
	"^damaging ailments cannot be inflicted on you .+$", "^defend with %d+%% of armour against hits from enemies that are further than %d+m away$",
	"^deflected hits cannot inflict %a+ on you$", "^enemies cannot leech life from you while you have a totem$", "^enemies in jagged ground you create .+$",
	"^enemies within %d+ metres .+$", "^enemies you fully armour break .+$", "^enemies you kill inflict .+$", "^enemies you kill on blood ground .+$",
	"^enemies killed by your melee totems .+$", "^enemies pinned by you .+$",
	"^every third slam skill .+$", "^every five rage also grants .+$", "^final strikes can be performed twice in succession$",
	"^fissures created by empowered attacks .+$", "^freeze you inflict can be consumed %+%d+ times? before being removed$",
	"^grenade skills require consuming .+$", "^hazards gain %d+%% critical damage bonus per second while armed, up to %d+%%$",
	"^leeching life from your hits causes your companion .+$", "^life flasks also recover mana$", "^mana flasks also recover life$",
	"^life recovery from your flasks also applies to your companions$", "^lightning damage from hits against enemies on shocked ground .+$",
	"^lightning damage from hits does not contribute to shock chance$", "^mana flask effects are not removed .+$", "^mana flasks gain .+$",
	"^modifiers which add a percentage of maximum energy shield .+$", "^non%-persistent area fire skills are detonators$",
	"^prevent %+%d+%% of damage from deflected critical hits$", "^raise shield inflicts parried on hit$", "^shocking hits have a %d+%% chance to also shock .+$",
	"^skills consuming heat .+$", "^skills detonated by detonators .+$", "^skills which create fissures deal %d+%% increased damage$",
	"^spells which do not already consume power charges .+$", "^successfully parrying a %a+ hit grants .+$", "^summon %d+ additional infernal hounds$",
	"^targets you electrocute are shocked$", "^the next fire spell you cast yourself after using a warcry is ancestrally boosted$",
	"^using a mana flask grants guard .+$", "^withered also causes enemies to deal %d+%% reduced damage$", "^you recoup %d+%% of damage taken by your shades as life$",
	"^you cannot be light stunned if you've been stunned recently$", "^your heavy stun buildup empties %d+%% faster if you've successfully parried recently$",
	"^companions in your presence have onslaught while you are shapeshifted$", "^allies in your presence regenerate %d+ rage per second .+$",
	"^attacks gain added physical damage equal to %d+%% of their life cost$",
	"^%+%d+%% to maximum elemental resistances while you have a totem$", "^%+%d+%% to maximum resistances of each elemental damage type you have been hit with recently$",
	"^%d+%% increased chaos damage over time per %d+%% capped chaos resistance$", "^%d+%% surpassing chance for shapeshift slam skills you use yourself to cause an aftershock$",
	"^%d+%% chance to aggravate bleeding on targets you hit with attacks$", "^%d+%% increased damage for each hazard triggered in the last %d+ seconds, up to %d+%%$",
	"^%d+%% increased life recovery rate per %d+%% missing unreserved life$", "^%d+%% increased %a+ regeneration rate per hazard triggered in the past %d+ seconds, up to %d+%%$",
	"^%d+%% of %a+ recovery from flasks also applies to %a+$", "^%d+%% reduced additional life loss from corrupted blood$",
	"^%d+%% increased attack damage for each different non%-instant spell you've used in the past %d+ seconds$", "^%d+%% chance to not destroy corpses when consuming them$",
	"^%d+%% increased parry hit area of effect$",
	"^%d+%% more damage against enemies affected by blood boils$", "^%d+%% chance for bleeding to be aggravated when inflicted against enemies on jagged ground$",
	"^%d+%% chance to gain a power charge when your shades die$", "^%d+%% increased effect of arcane surge on you per ten percent missing mana$",
	"^%d+%% increased elemental ailment application if you have shapeshifted to an animal form recently$", "^%d+%% of blood loss on enemies leeched as life on killing blow$",
	"^%d+%% chance to revive a random permanent minion whenever you use a command skill$", "^%d+%% chance for projectiles to pierce enemies within %d+m distance of you$",
	"^%d+%% chance on consuming a shock on an enemy to reapply it$", "^%d+%% increased chance to block if you've blocked a hit with a blocking skill recently$",
	"^%d+%% increased magnitude of bleeding you inflict if you have consumed bleeding recently$", "^%d+%% chance to gain a random elemental infusion when you use a mana flask$",
	"^%d+%% increased effect of intimidate inflicted by boosted skills$", "^%d+%% of life flask recovery applied instantly when on low life$",
	"^%d+%% increased magnitude of bleeding for each time you have hit an enemy recently, up to %d+%%$", "^%d+%% chance to gain onslaught on killing blow with axes$",
	"^%d+%% increased minion damage while you have at least two different active offerings$", "^%d+%% more armour from equipped boots while you have a totem$",
	-- gear
	"^%+%d+ to level of socketed %a+ gems$", "^%+%d+ to strength, dexterity or intelligence$", "^%d+%% increased strength, dexterity or intelligence$",
	"^%+%d+ to maximum number of spectral spirits$", "^triggers level %d+ spectral spirits when equipped$", "^%d+%% chance to gain volatility on kill$",
	"^%d+%% chance to recover %d+%% of maximum mana when you use a skill$", "^%d+%% chance to create desecrated ground when you block$",
	"^%d+%% increased minion damage per different command skill used in the past %d+ seconds$", "^%d+%% increased movement speed while on burning, chilled or shocked ground$",
	"^%d+%% chance to gain a power, frenzy, or endurance charge on kill$", "^%d+%% chance for charms you use to not consume charges$",
	"^%d+%% increased bonuses gained from shapeshifting forms$", "^%d+%% chance to gain a power charge when you %a+$", "^%d+%% reduced effect of small passive skills in radius$",
	"^%d+%% chance for skills to retain %d+%% of glory on use$", "^%d+%% increased magnitude of unholy might buffs you grant$", "^enemies killed by your hits are destroyed$",
	"^gain onslaught for %d+ seconds when hit$", "^you gain onslaught for %d+ seconds when hit$", "^grants %d+%% of life recovery to minions$",
	"^blind enemies on hit while you have .+ socketed in your tree$", "^debilitate enemies on hit while you have .+ socketed in your tree$",
	"^inflict elemental exposure on hit while you have .+ socketed in your tree$", "^cast level %d+ .+ on hit$", "^grants level %d+ aspect of the %a+ skill$",
	"^chance to poison is calculated from your base chance to inflict bleeding instead$", "^chance to inflict bleeding is calculated from your base chance to poison instead$",
	"^chill nearby enemies when you block$", "^%a+ and %a+ damage in radius are transformed to apply to %a+ damage$", "^eternal iron hook$", "^totemic wood lure$",
	"^grants immunity to corrupted blood .+$", "^has %+%d+ to %a+ ?%a* ?%a* per %d+ player levels$", "^increases and reductions to projectile speed also apply to projectile damage$",
	"^inflict anaemia on hit, .+$", "^life leech can overflow maximum life$", "^melee attacks fire %d+ additional projectiles$", "^melee attacks fire an additional projectile$",
	"^on corruption, item gains two enchantments$", "^poison you inflict is reflected to you$", "^recover %d+ runic ward when a charm is used$",
	"^recover %d+%% of your maximum mana when an enemy dies in your presence$", "^sealed skills have %+%d+ to maximum seals$",
	"^shield skills fully break armour when they heavy stun targets$", "^skills which create fissures have a %d+%% chance to create an additional fissure$",
	"^socketed non%-curse aura gems have %d+%% increased aura effect$", "^tempest bells are destroyed after an additional %d+ hits$",
	"^when your marks are consumed, .+$", "^you take %+%d+%% of damage from blocked hits while blocking$", "^your minions are gigantic if they have revived recently$",
	"^bears the mark of the abyssal lord$",
}) do whole(p) end
-- Waystone, Tablet and Precursor lines change the area, not the character.
for _, p in ipairs({ "^area .+$", "^abyss.+$", "^%d+ additional rare monsters are spawned from abysses$", "^natural rare monsters in area .+$",
	"^players .+$", "^monsters inflict .+$", "^after killing a rare or unique monster$" }) do
	special[p] = { flag(none("AreaModifier")) }
end


-- 5e. Fifth batch (12 Dec 2026): lines on unique items in the game. With maths:
special["^convert (%d+)%% of fire damage with mace skills to cold damage$"] = function(num) return { mod("FireDamageConvertToCold", "BASE", num, nil, ModFlag.Mace) } end
-- Read, no number. Written by a script from each item's own text (two-line ones joined as the calculator's item reader joins
-- them); "Take 40% less Damage from Hits" is under "Alternating every 5 seconds:", so it is not on all the time.
for _, p in ipairs({
	"^until you take no damage to life for [%d%.]+ seconds$",
	"^%d+%% chance that if you would gain .+, you instead gain up to .+$", -- one line; the two-line Power Charge one is above
	"^%+[%d%.]+%% chance to be poisoned$",
	"^[%d%.]+ to [%d%.]+ added physical thorns damage per runic plate$",
	"^[%d%.]+%% chance for energy shield recharge to start when you kill an enemy$",
	"^[%d%.]+%% chance for spell damage with critical hits to be lucky$",
	"^[%d%.]+%% chance to avoid death from hits$",
	"^[%d%.]+%% chance to be inflicted with bleeding when hit$",
	"^[%d%.]+%% chance to deal your thorns damage to enemies you hit with melee attacks$",
	"^[%d%.]+%% chance to gain a power charge on hit$",
	"^[%d%.]+%% chance to load a bolt into all crossbow skills on kill$",
	"^[%d%.]+%% increased chance to be afflicted by ailments when hit$",
	"^[%d%.]+%% increased corrupted charms effect duration$",
	"^[%d%.]+%% increased damage with hits against targets in your presence$",
	"^[%d%.]+%% increased experience gain$",
	"^[%d%.]+%% increased maximum divinity$",
	"^[%d%.]+%% increased rarity of items dropped by enemies killed with a critical hit$",
	"^[%d%.]+%% less life flask recovery$",
	"^[%d%.]+%% of charges consumed by used charms are granted to your life flasks$",
	"^[%d%.]+%% of charges consumed by used life flasks are granted to your charms$",
	"^[%d%.]+%% of damage taken from hits bypasses energy shield if energy shield is below half$",
	"^[%d%.]+%% of melee physical damage taken reflected to attacker$",
	"^[%d%.]+%% of physical damage dealt by your hits causes blood loss$",
	"^[%d%.]+%% reduced critical spell damage bonus per critical hit you've dealt with spells recently$",
	"^[%d%.]+%% reduced duration of curses on you$",
	"^[%d%.]+%% reduced maximum divinity per corrupted item equipped$",
	"^aggravate bleeding on enemies when they enter your presence$",
	"^aggravate bleeding on targets you critically hit with attacks$",
	"^all damage taken from hits contributes to magnitude of chill inflicted on you$",
	"^all damage taken from hits while bleeding contributes to magnitude of chill on you$",
	"^all damage taken from hits while poisoned contributes to magnitude of chill on you$",
	"^allies in your presence have block chance equal to yours$",
	"^allies in your presence regenerate [%d%.]+%% of their maximum life per second$",
	"^alternating every [%d%.]+ seconds: take [%d%.]+%% less damage from hits$",
	"^arrows return if they have pierced a target which had fully broken armour$",
	"^attack hits inflict spectral fire for [%d%.]+ seconds$",
	"^attack projectiles return if they pierced at least [%d%.]+ times$",
	"^blind chilled enemies on hit$",
	"^blind targets when you poison them$",
	"^breaks armour equal to [%d%.]+%% of damage from hits with this weapon$",
	"^cannot be light stunned by deflected hits$",
	"^cannot be used manually$",
	"^cannot use life flasks$",
	"^convert [%d%.]+%% of maximum energy shield to maximum divinity$",
	"^copy a random modifier from each enemy in your presence when you shapeshift to an animal form$",
	"^create a fragment of divinity in your presence every [%d%.]+ seconds$",
	"^curses you inflict are reflected back to you$",
	"^curses you inflict spread to enemies within [%d%.]+ metres when cursed enemy dies$",
	"^damage blocked is recouped as mana$",
	"^damage of enemies hitting you is unlucky while you are on low life$",
	"^damage over time bypasses your energy shield$",
	"^damage over time cannot bypass your energy shield$",
	"^deal [%d%.]+%% of overkill damage to enemies within [%d%.]+ metres of the enemy killed$",
	"^deals [%d%.]+%% of current mana as chaos damage to you when effect ends$",
	"^dodge roll avoids all hits$",
	"^dodge roll passes through enemies$",
	"^drop ignited ground while moving, which lasts [%d%.]+ seconds and ignites as though dealing fire damage equal to [%d%.]+%% of your maximum life$",
	"^drop shocked ground while moving, lasting [%d%.]+ seconds$",
	"^enemies are culled on block$",
	"^enemies in your presence are ignited as though dealt [%d%.]+ base fire damage$",
	"^enemies in your presence gain [%d%.]+ gruelling madness each second$",
	"^enemies in your presence killed by anyone count as being killed by you instead$",
	"^energy generation is doubled$",
	"^energy shield recharge is not interrupted by damage if recharge began recently$",
	"^energy shield recharge starts when you use a mana flask$",
	"^every [%d%.]+ seconds during effect, deal [%d%.]+%% of mana spent in those seconds as chaos damage to enemies within [%d%.]+ metres$",
	"^every [%d%.]+ seconds, consume a nearby corpse to recover [%d%.]+%% of maximum life$",
	"^every [%d%.]+ seconds, gain a random non%-damaging shrine buff for [%d%.]+ seconds$",
	"^every [%d%.]+ seconds, recover [%d%.]+ life for every [%d%.]+ life recovery per second from regeneration$",
	"^every second slam skill you use while shapeshifted is ancestrally boosted$",
	"^every second strike skill you use while shapeshifted is ancestrally boosted$",
	"^excess life recovery from leech is applied to energy shield$",
	"^flasks do not recover life$",
	"^fully armour broken enemies you kill with hits shatter$",
	"^gain [%d%.]+ dark whisper every second there is a cursed enemy in your presence$",
	"^gain [%d%.]+ explosive rhythm every [%d%.]+ times you use a grenade skill$",
	"^gain [%d%.]+ fear incarnate when you cull a target$",
	"^gain [%d%.]+ fragile regrowth each second$",
	"^gain [%d%.]+ guard for [%d%.]+ seconds per combo expended when using skills$",
	"^gain [%d%.]+ runefather's boast per power of targets affected by runefather's challenge you kill$",
	"^gain [%d%.]+ runic binding on hit with spells, no more than once every [%d%.]+ seconds$",
	"^gain [%d%.]+%% of damage as chaos damage per undead minion$",
	"^gain a random charge on reaching maximum rage, no more than once every [%d%.]+ seconds$",
	"^gain finality for [%d%.]+ seconds per combo expended when using skills$",
	"^gain overencumbrance for [%d%.]+ seconds when you dodge roll$",
	"^gain physical thorns damage equal to [%d%.]+%% %- [%d%.]+%% of maximum life$",
	"^hits with this weapon have [%d%.]+%% chance to trigger molten shower per [%d%.]+ strength$",
	"^inflict cold exposure on igniting an enemy$",
	"^inflict elemental exposure to enemies [%d%.]+ metres in front of you$",
	"^inflict fire exposure on shocking an enemy$",
	"^inflict lightning exposure on critical hit$",
	"^inflicts elemental exposure when this weapon fully breaks armour$",
	"^inflicts runefather's challenge on enemies [%d%.]+ metres in front of you when raised, no more than once every [%d%.]+ seconds$",
	"^leeches [%d%.]+%% of maximum life when you cast a spell$",
	"^life and mana flasks can be equipped in either slot$",
	"^life recovery from flasks can overflow maximum life$",
	"^life recovery from flasks is instant$",
	"^life recovery other than flasks cannot recover life to above low life$",
	"^life that would be lost by taking damage is instead reserved until you take no damage to life for [%d%.]+ seconds$",
	"^lightning damage of enemies hitting you is unlucky during effect$",
	"^lightning damage of enemies hitting you is unlucky$",
	"^lose [%d%.]+ life when you use a skill$",
	"^lose all power charges on reaching maximum power charges$",
	"^lose all rage on reaching maximum rage$",
	"^lose all runic bindings when you shapeshift to gain that much unbound potential$",
	"^maim on critical hit$",
	"^mana recovery from flasks can overflow maximum mana during effect$",
	"^mana recovery other than regeneration cannot recover mana$",
	"^maximum [%d%.]+ fragile regrowth$",
	"^minions cannot die while affected by a life flask$",
	"^minions have [%d%.]+%% chance to inflict gruelling madness on hit$",
	"^modifiers gained this way are lost after [%d%.]+ seconds or when you next shapeshift$",
	"^moving while bleeding doesn't cause you to take extra damage$",
	"^non%-unique life flasks apply their effects constantly$",
	"^off%-hand hits inflict runefather's challenge$",
	"^on%-kill effects happen twice$",
	"^parried enemies take more spell damage instead of more attack damage$",
	"^physical damage of enemies hitting you is unlucky$",
	"^projectiles pierce all ignited enemies$",
	"^recover [%d%.]+%% of missing life before being hit by an enemy$",
	"^recover life equal to [%d%.]+%% of mana flask's recovery amount when used$",
	"^recover mana equal to [%d%.]+%% of life flask's recovery amount when used$",
	"^recovery from life flasks cannot be instant$",
	"^recovery from your life flasks cannot be applied to anything other than you$",
	"^remnants you create affect allies in your presence as well as you when collected$",
	"^remove all explosive rhythm on reaching [%d%.]+ to gain explosive fervour for [%d%.]+ seconds$",
	"^repeatable attacks with this bow repeat %+[%d%.]+ times if no enemies are in your presence$",
	"^rolls only the minimum or maximum damage value for each damage type$",
	"^sacrifice [%d%.]+ life to not consume the last bolt when firing$",
	"^sacrifice [%d%.]+%% of mana and they leech that mana$",
	"^sacrifice [%d%.]+%% of maximum life to gain that much energy shield when you cast a spell$",
	"^share charges with allies in your presence$",
	"^shocks you when you reach maximum power charges$",
	"^skills cost divinity instead of mana or life$",
	"^skills have [%d%.]+%% longer perfect timing window during effect$",
	"^skills which empower an attack have [%d%.]+%% chance to not count that attack$",
	"^spear skills inflict a bloodstone lance on hit, up to a maximum of [%d%.]+ on each target$",
	"^spells fire projectiles in a circle$",
	"^spells have a [%d%.]+%% chance to inflict withered for [%d%.]+ seconds on hit$",
	"^take [%d%.]+%% of mana costs you pay for skills as physical damage$",
	"^thorns can retaliate against all hits$",
	"^when a party member in your presence casts a spell, you$",
	"^when you consume a charge trigger chaotic surge to gain [%d%.]+ chaos surges$",
	"^when you reload, triggers gemini surge to alternately gain [%d%.]+ cold surges or [%d%.]+ fire surges$",
	"^withered does not expire on enemies ignited by you$",
	"^withered you inflict has infinite duration$",
	"^you can have any number of companions of different types$",
	"^you cannot be chilled for [%d%.]+ seconds after being chilled$",
	"^you cannot be frozen for [%d%.]+ seconds after being frozen$",
	"^you cannot be ignited for [%d%.]+ seconds after being ignited$",
	"^you cannot be shocked for [%d%.]+ seconds after being shocked$",
	"^you have a smoke cloud around you while stationary$",
	"^you take fire damage instead of physical damage from bleeding$",
	"^your critical hit chance cannot be rerolled$",
	"^your life flask also applies to your minions$",
	"^your other modifiers to rarity of items found do not apply$",
	"^your speed is unaffected by slows while sprinting$",
}) do whole(p) end

-- 5f. Lines that counted for nothing (26 Dec 2026), each by its own words. What the words leave open (how often a charge is there,
--     how much Glory was spent) is a setting in config.lua, empty until the player fills it in.
local function cap(s) return (s:gsub("^%l", string.upper)) end
local function of(var, limit) return { type = "Multiplier", var = var, limit = limit } end
-- Nebuloch. The game keeps skills that use up Endurance Charges themselves out of it
special["^damaging attacks which do not already consume endurance charges consume an endurance charges? if able to gain (%d+)%% of damage as chaos damage$"] = function(num)
	return { mod("DamageGainAsChaos", "BASE", num / 100, nil, ModFlag.Attack, 0, { type = "SkillType", skillType = SkillType.SkillConsumesEnduranceChargesOnUse, neg = true }, of("OurNebulochShare", 100)) }
end
-- The Taming: the stated chance, for each element (added up in CalcOffence: tools/eng_patch.py)
local groundElement = { ignited = "Fire", chilled = "Cold", shocked = "Lightning" }
local function boosted(num, ground) return groundElement[ground] and { mod("OurBoostedBy" .. groundElement[ground], "BASE", num) } end
for ground in pairs(groundElement) do
	special["^([%d%.]+)%% chance to count as being boosted by " .. ground .. " ground,?$"] = function(num) return boosted(num, ground) end
	special["^wind skills which can be boosted by elemental ground surfaces count as being boosted by " .. ground .. " ground$"] = boosted(100, ground)
end
-- The Thaumic Draw: the buffs' own numbers for attacks are in the two skills (tools/eng_patch.py)
special["^benefits granted by archmage also apply to attacks$"] = { flag("Condition:OurArchmageAttacks") }
special["^benefits granted by mana tempest also apply to attacks$"] = { flag("Condition:OurManaTempestAttacks", { type = "Condition", var = "OurInManaTempest" }) }
-- Olrovasara: on the weapon itself
special["^on hitting an enemy, gains maximum added lightning damage equal to the enemy's power for (%d+) seconds, up to a total of (%d+)$"] = function(_, _, most)
	return { mod("LightningMax", "BASE", 1, nil, ModFlag.Attack, 0, { type = "Condition", var = "{Hand}Attack" }, of("OurOlrovasara", tonumber(most))) }
end
-- No Mercy
special["^deal up to (%d+)%% more damage to enemies based on their missing concentration$"] = function(num) return { mod("Damage", "MORE", num / 100, of("OurMissingConcentration", 100)) } end
-- Viridi's Will, Solaris' Wrath, Lunaris' Despair: the calculator's own sign that a skill used up a Frenzy Charge
special["^skills that have consumed a frenzy charge gain (%d+)%% of damage as extra (%a+) damage$"] = function(num, _, kind)
	return { mod("DamageGainAs" .. cap(kind), "BASE", num, { type = "SkillType", skillType = SkillType.SkillConsumesFrenzyChargesOnUse }, { type = "MultiplierThreshold", var = "RemovableFrenzyCharge", threshold = 1 }, { type = "Condition", var = "CannotConsumeCharges", neg = true }) }
end
-- Thrill of the Fight
special["^consuming glory grants you (%d+)%% increased attack damage per glory consumed for %d+ seconds, up to (%d+)%%$"] = function(num, _, most)
	return { mod("Damage", "INC", num, nil, ModFlag.Attack, 0, { type = "Multiplier", var = "OurGloryConsumed", limit = tonumber(most), limitTotal = true }) }
end
-- Melting Flames: on the enemy, for good
special["^enemies ignited by you permanently take (%d+)%% increased fire damage for each second they have ever been ignited by you, up to a maximum of (%d+)%%$"] = function(num, _, most)
	return { mod("EnemyModifier", "LIST", { mod = mod("FireDamageTaken", "INC", num, { type = "Multiplier", var = "OurIgnitedSeconds", limit = tonumber(most), limitTotal = true }) }) }
end
-- Target: Cadigan's Forge
special["^%+(%d+) to maximum runic ward per (%d+) armour and evasion on equipped body armour$"] = function(num, _, div) return { mod("Ward", "BASE", num, { type = "PerStat", statList = { "ArmourOnBody Armour", "EvasionOnBody Armour" }, div = tonumber(div) }) } end
special["^%+(%d+) to maximum runic ward per (%d+) energy shield on equipped body armour$"] = function(num, _, div) return { mod("Ward", "BASE", num, { type = "PerStat", stat = "EnergyShieldOnBody Armour", div = tonumber(div) }) } end
-- Adaptations (the game's keyword help): less damage of that kind from Hits, 3 at a time. "Double" counts each one twice
special["^(%d+)%% less damage taken of each elemental damage type per matching adaptation$"] = function(num)
	local out = {}
	for _, el in ipairs({ "Fire", "Cold", "Lightning" }) do out[#out + 1] = mod(el .. "DamageTakenWhenHit", "MORE", -num, { type = "Multiplier", var = "Our" .. el .. "Adaptations" }) end
	return out
end
special["^double adaptation effect$"] = {}
for _, el in ipairs({ "Fire", "Cold", "Lightning" }) do
	table.insert(special["^double adaptation effect$"], mod("Multiplier:Our" .. el .. "Adaptations", "BASE", 1, { type = "Multiplier", var = "Our" .. el .. "AdaptationsSet" }))
end
-- Idol of Thruldana: the calculator knew only "faster"
special["^poisons you inflict deal damage (%d+)%% slower$"] = function(num) return { mod("PoisonFaster", "INC", -num) } end
-- The Hollow Mask
special["^(%d+)%% increased reservation efficiency of remnant skills$"] = function(num) return { mod("ReservationEfficiency", "INC", num, { type = "SkillType", skillType = SkillType.GeneratesRemnants }) } end
-- Queen of the Forest (CalcDefence: tools/eng_patch.py)
special["^increases movement speed by (%d+)%%, plus (%d+)%% per (%d+) evasion rating, up to a maximum of (%d+)%%$"] = function(num, _, plus, div, most)
	return { mod("OurEvasionMovement", "LIST", { base = num, plus = tonumber(plus), div = tonumber(div), most = tonumber(most) }) }
end
special["^other modifiers to movement speed except for sprinting do not apply$"] = { flag("OurOnlyThisMovement") }

-- 5g. The second round (26 Dec 2026): lines of runes and idols. (A rune's long line comes in two pieces, as the game breaks it.)
-- Idol of the Sycophant in a sceptre
rw("^companions in your presence gain ", "companions gain ")
rw("^companions in your presence have ", "companions have ")
-- Idol of Grold: the kinds are counted in CalcPerform (tools/eng_patch.py)
special["^(%d+)%% increased damage per each different companion in your presence$"] = function(num)
	return { mod("Damage", "INC", num, of("OurCompanionKinds"), { type = "Condition", var = "CompanionInPresence" }) }
end
-- Emergent Possibility: Runes only (counted in CalcSetup)
special["^gain (%d+)%% of damage as extra damage of a random element per$"] = function(num) return { mod("DamageGainAsRandom", "BASE", num, of("OurRunesInEquipment")) } end
special["^rune socketed in equipped items$"] = { flag(none("NotInCalcMaths")) }
-- Jiquani's Thesis: the calculator has the maths, for the line in one piece
special["^%s*apply to energy shield recharge rate$"] = { flag(none("NotInCalcMaths")) }
-- Carved Majesty: Onslaught is 20% increased Skill Speed. Its own tick box: how often they do is play
special["^companions gain onslaught for %d+ seconds on hitting your marked targets$"] = {
	mod("MinionModifier", "LIST", { mod = flag("Condition:Onslaught") }, { type = "SkillType", skillType = SkillType.CreatesCompanion }, { type = "Condition", var = "OurCompanionsHitMarked" })
}
-- Warding Rune of Annihilation
special["^attacks spend (%d+)%% of your maximum runic ward if possible to gain that much added physical damage$"] = function(num)
	local out = {}
	for _, m in ipairs({ "PhysicalMin", "PhysicalMax" }) do out[#out + 1] = mod(m, "BASE", 1, nil, ModFlag.Attack, 0, { type = "PercentStat", stat = "Ward", percent = num }, { type = "Condition", var = "OurWardToSpend" }) end
	return out
end

-- 6. The try. the calculator reads the line first, both its passes, with its own lists only, exactly as before. Only if it
--    cannot read the whole line are our words lent to its lists, and the line, then the line rewritten by our pairs,
--    read again; the lists are given back as they were straight after.
local function engTry(parseMod, line)
	local list, extra = parseMod(line, 1)
	if list and extra then
		list, extra = parseMod(line, 2)
	end
	return list, extra
end
local function withOurs(fn, a, b)
	local saved = {}
	for i, t in ipairs(ourLists) do
		saved[i] = {}
		for k, v in pairs(t) do
			saved[i][k] = engLists[i][k]
			engLists[i][k] = v
		end
	end
	local ok, list, extra = pcall(fn, a, b)
	for i, t in ipairs(ourLists) do
		for k in pairs(t) do
			engLists[i][k] = saved[i][k]
		end
	end
	if not ok then error(list, 0) end
	return list, extra
end
-- 26 Dec 2026: lines on worn uniques that the calculator's maths has everything for, and its reader no words
special["^projectile attacks chain an additional time$"] = { mod("ChainCountMax", "BASE", 1, nil, bor(ModFlag.Attack, ModFlag.Projectile)) }        -- Belmund's Bane
special["^bolts pierce (%d+) additional targets?$"] = function(num) return { mod("PierceCount", "BASE", num, nil, ModFlag.Crossbow) } end                -- Ancestral Arbalest
special["^you are unaffected by ignite$"] = { mod("SelfIgniteEffect", "MORE", -100) }                                                                -- Goldshaper
-- (as the calculator has it everywhere: Mana is full but for what is reserved)
special["^%+(%d+)%% to block chance per (%d+)%% of maximum mana you have$"] = function(num, _, div) return { mod("BlockChance", "BASE", num, { type = "PerStat", stat = "ManaUnreservedPercent", div = tonumber(div) }) } end   -- Stone of Lazhwar
special["^(%d+)%% increased spell damage per (%d+) unreserved spirit$"] = function(num, _, div) return { mod("Damage", "INC", num, nil, ModFlag.Spell, { type = "PerStat", stat = "SpiritUnreserved", div = tonumber(div) }) } end   -- The Sands of Time
special["^(%d+)%% increased mana regeneration rate per (%d+) reserved spirit$"] = function(num, _, div) return { mod("ManaRegen", "INC", num, { type = "PerStat", stat = "SpiritReserved", div = tonumber(div) }) } end
special["^%+(%d+) to maximum life per charm$"] = function(num) return { mod("Life", "BASE", num, { type = "Multiplier", var = "OurCharmsWorn" }) } end          -- Elevore (tools/eng_patch.py counts the charms)

-- What flasks and charms do (27 Dec 2026): headless.lua says how much, how long and how often for each one worn, so these count there
for _, p in ipairs({ "^mana flasks gain .+$", "^%d+%% chance for charms you use to not consume charges$", "^[%d%.]+%% less life flask recovery$", "^flasks do not recover life$", "^non%-unique life flasks apply their effects constantly$",
	"^recovery from life flasks cannot be instant$" }) do special[p] = nil end
special["^mana flasks gain ([%d%.]+) charges? per second$"] = function(num) return { mod("ManaFlaskChargesGenerated", "BASE", num) } end
special["^(%d+)%% chance for charms you use to not consume charges$"] = function(num) return { mod("CharmChanceNotConsumeCharges", "BASE", num) } end
special["^([%d%.]+)%% less life flask recovery$"] = function(num) return { mod("FlaskLifeRecovery", "MORE", -num) } end
special["^flasks do not recover life$"] = { flag("LifeFlaskDoesNotApply") }
special["^non%-unique life flasks apply their effects constantly$"] = { flag("OurLifeFlasksConstant") }
special["^recovery from life flasks cannot be instant$"] = { flag("OurLifeFlaskNotInstant") }
special["^increases and reductions to mana regeneration rate also apply to amount of mana recovered by flasks$"] = { flag("OurManaRegenForFlasks") }

-- 5h. Every passive of the tree, tried one by one (tools/test_every_passive.py, 27 Dec 2026): the ones that were read and counted for nothing
--     though the game's words say the number. What a line leaves open (how long, how many, is it that use?) is a setting, off or empty at first.
local function drop(list) for _, p in ipairs(list) do special[p] = nil end end
drop({ "^%d+%% increased magnitude of curses you inflict on targets per impale on them up to %d+%%$", "^charms applied to you have .+ per empty charm slot$", "^fragment skills .+$", "^skills which create fissures deal %d+%% increased damage$", "^skills which create fissures have (%d+)%% increased duration$", "^invocation spells .+$",
	"^%d+%% increased attack damage for each different non%-instant spell you've used in the past %d+ seconds$", "^%d+%% increased spell damage for each different non%-instant attack you've used in the past %d+ seconds$",
	"^%d+%% increased chaos damage per darkness spent in the last %d+ seconds up to %d+%%$", "^%d+%% increased magnitude of bleeding you inflict if you have consumed bleeding recently$",
	"^%d+%% increased magnitude of bleeding for each time you have hit an enemy recently, up to %d+%%$", "^%d+%% increased life recovery rate per %d+%% missing unreserved life$",
	"^%d+%% increased effect of arcane surge on you per ten percent missing mana$", "^enemies pinned by you .+$", "^%+%d+ to maximum darkness$", "^every (%d+) seconds, consume a corpse in your presence to gain (%d+) defiler$",
	"^bone spells remove %d+ defiler if able to gain %d+%% increased critical hit chance$", "^take %-?%d+ physical damage from hits while you have defiler$", "^spells which do not already consume power charges .+$",
	"^%d+%% increased minion damage while you have at least two different active offerings$", "^damage penetrates %d+%% elemental resistances for each time you've used a skill that requires glory .+$",
	"^%d+%% increased chaos damage over time per %d+%% capped chaos resistance$", "^%d+%% more damage against enemies affected by blood boils$", "^enemies in jagged ground you create .+$",
	"^withered also causes enemies to deal %d+%% reduced damage$", "^every five rage also grants .+$", "^%+%d+%% to maximum resistances of each elemental damage type you have been hit with recently$",
	"^%d+%% more armour from equipped boots while you have a totem$", "^hazards gain %d+%% critical damage bonus per second while armed, up to %d+%%$", "^skills consuming heat .+$",
	"^when you shapeshift to human form, gain .+$", "^successfully parrying a %a+ hit grants .+$", "^gain %d+ satiated each second while standing on blood ground$", "^you have onslaught while at maximum satiated$",
	"^companions in your presence have onslaught while you are shapeshifted$", "^you have stolen sight while a blinded enemy is in your presence$", "^gain champion of %a+ for %d+ seconds when you enter a %a+ stance$",
	"^gain a stack of jade every second$", "^central projectile of owl feather%-empowered skills leaves a trail of soaring ground$", "^enemies within %d+ metres .+$", "^reveal weaknesses against rare and unique enemies$",
	"^the next attack you use within (%d+) seconds after heavy stunning a rare or unique enemy is ancestrally boosted$", "^the next fire spell you cast yourself after using a warcry is ancestrally boosted$",
	"^your strikes are vampirically boosted once every %d+ seconds$", "^your next strike skill is vampirically boosted after using a life flask$", "^%d+%% of life flask recovery applied instantly when on low life$",
	"^%d+%% of %a+ recovery from flasks also applies to %a+$", "^defend with %d+%% of armour against hits from enemies that are further than %d+m away$",
	"^lose a mountain's teaching when you are hit, or when you use or sustain an attack that benefits from mountain's teachings$", "^you and your keeper of the flame .+$",
	"^(%d+)%% surpassing chance per enemy power to gain mountain's teachings on immobilising an enemy, up to a maximum of (%d+)$", "^minions revive %d+%% faster if all your minions are companions$",
	"^gain (%d+) druidic prowess for every (%d+) total rage spent$", "^when you have both champion of sarn and champion of theopolis become a master of the arena for %d+ seconds instead$",
	"^(%d+)%% reduced duration of (%a+) inflicted on you while you have a totem$", "^%d+%% increased parry hit area of effect$",
	"^traps triggered by breaking stealth grant bonuses to the skills they trigger based on order triggered: first trap: %d+%% chance for damage with hits to be lucky second trap: %d+%% chance for damage with hits to be lucky third trap: %d+%% chance for damage with hits to be lucky$",
	"^traps triggered by breaking stealth grant bonuses to the skills they trigger based on order triggered: first trap: %d+%% increased damage second trap: %d+%% increased immobilisation buildup third trap: %d+%% increased magnitude of non%-damaging ailments$",
	"^traps triggered by breaking stealth gain bonuses based on order triggered: first trap: %+%d+%% surpassing chance to rearm second trap: %+%d+%% surpassing chance to rearm third trap: %+%d+%% surpassing chance to rearm$" })
-- the calculator's own file has a minus and "increased" (Self Sacrificing), and the letter n for a new line (Tawhoa's Overgrowth)
rw("^%-(%d+)%% increased ", "%1%% reduced ")
special["^nskills used by overgrown totems have: .+ aftershock$"] = { flag(none("NotInCalcMaths")) }
-- kinds of Skill
pre["^fragment skills deal "] = { tag = { type = "SkillType", skillType = SkillType.Fragment } }
pre["^fragment skills have "] = { tag = { type = "SkillType", skillType = SkillType.Fragment } }
pre["^skills which create fissures deal "] = { tag = { type = "SkillType", skillType = SkillType.CreatesFissure } }
pre["^skills which create fissures have "] = { tag = { type = "SkillType", skillType = SkillType.CreatesFissure } }
pre["^invocation spells have "] = { keywordFlags = KeywordFlag.Spell, tag = { type = "Condition", var = "InvocationSkill" } }
whole("^fragment skills have %d+%% %a+ detonation time$")
whole("^fragment skills have %d+%% increased area of effect per second of detonation time$")
whole("^fragment skills fire %d+ additional projectiles?.*$")          -- (one enemy can be hit by one Fragment of a volley only)
-- how many of something: a count in config.lua
special["^(%d+)%% increased attack damage for each different non%-instant spell you've used in the past %d+ seconds$"] = function(num) return { mod("Damage", "INC", num, nil, ModFlag.Attack, 0, of("DifferentSpellsCastRecently")) } end
special["^(%d+)%% increased spell damage for each different non%-instant attack you've used in the past %d+ seconds$"] = function(num) return { mod("Damage", "INC", num, nil, ModFlag.Spell, 0, of("OurDifferentAttacks")) } end
special["^(%d+)%% increased chaos damage per darkness spent in the last %d+ seconds up to (%d+)%%$"] = function(num, _, most) return { mod("ChaosDamage", "INC", num, { type = "Multiplier", var = "OurDarknessSpent", limit = tonumber(most), limitTotal = true }) } end
special["^(%d+)%% increased cast speed per spell echoed recently, up to (%d+)%%$"] = function(num, _, most) return { mod("Speed", "INC", num, nil, ModFlag.Cast, 0, { type = "Multiplier", var = "OurSpellsEchoed", limit = tonumber(most), limitTotal = true }) } end
special["^hazards gain (%d+)%% critical damage bonus per second while armed, up to (%d+)%%$"] = function(num, _, most) return { mod("CritMultiplier", "BASE", num, { type = "SkillType", skillType = SkillType.Hazard }, { type = "Multiplier", var = "OurHazardSeconds", limit = tonumber(most), limitTotal = true }) } end
special["^when you shapeshift to human form, gain (%d+)%% increased spell damage per second you were shapeshifted, up to a maximum of (%d+)%%, for %d+ seconds$"] = function(num, _, most) return { mod("Damage", "INC", num, nil, ModFlag.Spell, 0, { type = "Multiplier", var = "OurShapeshiftedSeconds", limit = tonumber(most), limitTotal = true }) } end
special["^damage penetrates (%d+)%% elemental resistances for each time you've used a skill that requires glory in the past %d+ seconds$"] = function(num) return { mod("ElementalPenetration", "BASE", num, of("OurGlorySkills")) } end
special["^spells which do not already consume power charges consume a power charge if able to deal (%d+)%% more damage$"] = function(num)
	return { mod("Damage", "MORE", num / 100, nil, ModFlag.Spell, 0, { type = "SkillType", skillType = SkillType.SkillConsumesPowerChargesOnUse, neg = true }, of("OurPowerShare", 100)) }
end
special["^(%d+)%% increased magnitude of bleeding for each time you have hit an enemy recently, up to (%d+)%%$"] = function(num, _, most) return { mod("AilmentMagnitude", "INC", num, nil, 0, KeywordFlag.Bleed, { type = "Multiplier", var = "OurHitsRecently", limit = tonumber(most), limitTotal = true }) } end
special["^(%d+)%% increased magnitude of curses you inflict on targets per impale on them up to (%d+)%%$"] = function(num, _, most) return { mod("CurseEffect", "INC", num, { type = "Multiplier", var = "ImpaleStacks", actor = "enemy", limit = tonumber(most), limitTotal = true }) } end
tags["if you have consumed bleeding recently"] = cond("OurConsumedBleeding")
tags["per ten percent missing mana"] = { tag = { type = "Multiplier", var = "OurMissingMana", div = 10 } }
tags["per (%d+)%% missing unreserved life"] = function(num) return { tag = { type = "Multiplier", var = "OurMissingLife", div = num } } end
special["^(%d+)%% increased chaos damage over time per (%d+)%% capped chaos resistance$"] = function(num, _, div) return { mod("ChaosDamage", "INC", num, nil, ModFlag.Dot, 0, { type = "PerStat", stat = "ChaosResist", div = tonumber(div) }) } end
special["^(%d+)%% increased minion damage while you have at least two different active offerings$"] = function(num) return { mod("MinionModifier", "LIST", { mod = mod("Damage", "INC", num) }, { type = "Condition", var = "OurTwoOfferings" }) } end
special["^skills consuming heat gain (%d+)%% of damage as extra fire damage$"] = function(num) return { mod("DamageGainAsFire", "BASE", num, { type = "SkillName", skillNameList = { "Explosive Grenade", "Cluster Grenade", "Incendiary Shot" }, includeTransfigured = true }, { type = "Condition", var = "OurHeatConsumed" }) } end
-- Defiler (the game's keyword help): having any grants 10% more Physical Spell damage
local whileDefiler = { type = "Condition", var = "OurDefiler" }
special["^bone spells remove %d+ defiler if able to gain (%d+)%% increased critical hit chance$"] = function(num) return { mod("CritChance", "INC", num, nil, ModFlag.Spell, 0, { type = "SkillType", skillType = SkillType.Bone }, whileDefiler) } end
special["^take %-(%d+) physical damage from hits while you have defiler$"] = function(num) return { mod("PhysicalDamageTakenWhenHit", "BASE", -num, whileDefiler) } end
-- Darkness: an Ambushing Attack spends all of it for 2% more damage each, 30 at most unless a line says more (config.lua)
special["^%+(%d+) to maximum darkness$"] = function(num) return { mod("Multiplier:OurDarknessMax", "BASE", num) } end
-- the enemy
local function onEnemy(m) return { mod("EnemyModifier", "LIST", { mod = m }) } end
special["^enemies pinned by you deal (%d+)%% reduced damage$"] = function(num) return onEnemy(mod("Damage", "INC", -num, { type = "Condition", var = "Pinned" })) end
rw("^enemies pinned by you cannot deal critical hits$", "pinned enemies cannot deal critical hits")
special["^withered also causes enemies to deal (%d+)%% reduced damage$"] = function(num) return onEnemy(mod("Damage", "INC", -num, { type = "Multiplier", var = "WitheredStack", limit = 10 })) end
special["^enemies in jagged ground you create take (%d+)%% increased damage$"] = function(num) return onEnemy(mod("DamageTaken", "INC", num, { type = "Condition", var = "OurOnJaggedGround" })) end
special["^(%d+)%% more damage against enemies affected by blood boils$"] = function(num) return { mod("Damage", "MORE", num, { type = "ActorCondition", actor = "enemy", var = "OurBloodBoils" }) } end
special["^enemies within %d+ metres of your shades are haunted$"] = { mod("AilmentMagnitude", "MORE", 10, nil, 0, bor(KeywordFlag.Bleed, KeywordFlag.Poison, KeywordFlag.Ignite), { type = "ActorCondition", actor = "enemy", var = "OurHaunted" }) }
whole("^enemies within %d+ metres have %d+%% reduced stealth detection range$")
special["^reveal weaknesses against rare and unique enemies$"] = { flag("OurRevealsWeakness", { type = "Condition", var = "EnemyHasOpenWeakness" }) }      -- (its 20% more: config.lua)
-- you
special["^%+(%d+)%% to maximum resistances of each elemental damage type you have been hit with recently$"] = function(num)
	local out = {}
	for _, el in ipairs({ "Fire", "Cold", "Lightning" }) do out[#out + 1] = mod(el .. "ResistMax", "BASE", num, { type = "Condition", var = "HitBy" .. el .. "DamageRecently" }) end
	return out
end
special["^(%d+)%% more armour from equipped boots while you have a totem$"] = function(num) return { mod("Armour", "MORE", num, { type = "SlotName", slotName = "Boots" }, { type = "Condition", var = "HaveTotem" }) } end
special["^defend with (%d+)%% of armour against hits from enemies that are further than (%d+)m away$"] = function(num, _, far) return { mod("ArmourDefense", "MAX", num - 100, { type = "MultiplierThreshold", var = "enemyDistance", threshold = far * 10 }) } end
special["^prevent ([%d%.]+)%% of life loss from hits per rage, up to a maximum of (%d+)%%, then lose that much life over %d+ seconds$"] = function(num, _, most) return { mod("LifeLossPrevented", "BASE", num, { type = "Multiplier", var = "Rage", limit = tonumber(most), limitTotal = true }) } end
special["^deflect all hits while in stealth$"] = { flag("OurDeflectAll", { type = "Condition", var = "InStealth" }) }                                      -- (eng_patch.py, CalcDefence)
special["^(%d+)%% of life flask recovery applied instantly when on low life$"] = function(num) return { mod("LifeFlaskInstantRecovery", "BASE", num, { type = "Condition", var = "LowLife" }) } end
special["^(%d+)%% of life recovery from flasks also applies to mana$"] = function(num) return { mod("OurLifeFlaskToMana", "BASE", num) } end                -- (headless.lua, flaskLines)
special["^(%d+)%% of mana recovery from flasks also applies to life$"] = function(num) return { mod("OurManaFlaskToLife", "BASE", num) } end
names["speed of recoup effects"] = "OurRecoupSpeed"                                                                                                       -- (eng_patch.py, CalcDefence)
-- buffs whose numbers are the game's keyword help
special["^gain %d+ satiated each second while standing on blood ground$"] = { mod("DamageGainAsPhysical", "BASE", 2, of("OurSatiated", 10)), mod("Life", "INC", 1, of("OurSatiated", 10)) }
special["^you have onslaught while at maximum satiated$"] = { flag("Condition:Onslaught", { type = "MultiplierThreshold", var = "OurSatiated", threshold = 10 }) }
special["^companions in your presence have onslaught while you are shapeshifted$"] = { mod("MinionModifier", "LIST", { mod = flag("Condition:Onslaught") }, { type = "SkillType", skillType = SkillType.CreatesCompanion }, { type = "Condition", var = "Shapeshifted" }) }
local blindedNear = { type = "MultiplierThreshold", var = "BlindedEnemyInPresence", threshold = 1 }
special["^you have stolen sight while a blinded enemy is in your presence$"] = { mod("Accuracy", "MORE", 20, blindedNear), mod("Evasion", "MORE", 20, blindedNear), mod("CritChance", "INC", 30, blindedNear) }
special["^gain champion of sarn for %d+ seconds when you enter a sand stance$"] = { mod("Speed", "INC", 10, { type = "Condition", var = "OurChampionOfSarn" }), mod("Evasion", "INC", 30, { type = "Condition", var = "OurChampionOfSarn" }) }
special["^gain champion of theopolis for %d+ seconds when you enter a blood stance$"] = { mod("BleedFaster", "INC", 10, { type = "Condition", var = "OurChampionOfTheopolis" }), mod("Armour", "INC", 30, { type = "Condition", var = "OurChampionOfTheopolis" }) }
special["^charms applied to you have (%d+)%% increased effect per empty charm slot$"] = function(num) return { mod("CharmEffect", "INC", num, { type = "ActorCondition", actor = "player" }, { type = "PerStat", stat = "EmptyCharms" }) } end      -- (the calculator knew it under other words)
local arena = { type = "Condition", var = "OurMasterOfTheArena" }
special["^when you have both champion of sarn and champion of theopolis become a master of the arena for %d+ seconds instead$"] = { mod("BleedFaster", "INC", 15, arena), mod("Speed", "INC", 15, arena), mod("Armour", "INC", 30, arena), mod("Evasion", "INC", 30, arena) }
-- (the 40% less damage from Hits of up to 30% of your Life is not in it: config.lua says so)
special["^(%d+)%% surpassing chance per enemy power to gain mountain's teachings on immobilising an enemy, up to a maximum of (%d+)$"] = {
	mod("Damage", "MORE", 15, nil, ModFlag.Attack, 0, { type = "SkillType", skillType = SkillType.UsedByTotem, neg = true }, { type = "SkillType", skillType = SkillType.Triggered, neg = true }, { type = "Condition", var = "OurMountainsTeachings" }),
	mod("StunThreshold", "MORE", 50, { type = "Condition", var = "OurMountainsTeachings" }) }
special["^lose a mountain's teaching when you are hit, or when you use or sustain an attack that benefits from mountain's teachings$"] = { flag("OurLosesTeachings", { type = "Condition", var = "OurMountainsTeachings" }) }
special["^you and your keeper of the flame melee hits grant the other flame training$"] = { flag("OurSharedTeachings"), mod("DamageGainAsChaos", "BASE", 4, nil, ModFlag.Attack, 0, of("OurFlameTraining", 5)), mod("MinionModifier", "LIST", { mod = mod("DamageGainAsChaos", "BASE", 4, nil, ModFlag.Attack, 0, { type = "Multiplier", var = "OurKeeperTraining", limit = 5, actor = "parent" }) }, { type = "SkillName", skillName = "Keeper of the Flame" }) }
special["^gain %d+ druidic prowess for every %d+ total rage spent$"] = { mod("Speed", "INC", 10, of("OurDruidicProwess", 3)) }
special["^you cannot recover energy shield from regeneration$"] = function() return { flag("NoEnergyShieldRegen") } end      -- (Scarred Faith)
special["^(%d+)%% increased effect of puppet master$"] = function(num) return { mod("Multiplier:OurPuppetEffect", "BASE", num) } end
special["^%+(%d+) maximum stacks of puppet master$"] = function(num) return { mod("Multiplier:OurPuppetMax", "BASE", num) } end
-- Intimidate: 10% increased damage taken and 10% reduced damage dealt
special["^(%d+)%% increased effect of intimidate$"] = function(num)
	local on = { type = "Condition", var = "Intimidated" }
	return { mod("EnemyModifier", "LIST", { mod = mod("DamageTaken", "INC", num / 10, on) }), mod("EnemyModifier", "LIST", { mod = mod("Damage", "INC", -num / 10, on) }) }
end
rw("^(%d+)%% reduced duration of (%a-)s? inflicted on you while you have a totem$", "%1%% reduced %2 duration on you while you have a totem")
special["^(%d+)%% increased parry hit area of effect$"] = function(num) return { mod("AreaOfEffect", "INC", num, { type = "SkillName", skillName = "Parry" }) } end
special["^minions revive (%d+)%% faster if all your minions are companions$"] = function(num) return { mod("MinionRevivalSpeed", "INC", num, { type = "Condition", var = "OurOnlyCompanions" }) } end      -- (CalcPerform: tools/eng_patch.py)
special["^gain a stack of jade every second$"] = { mod("PhysicalDamageReduction", "BASE", 1, of("OurJade", 10)) }
local onSoaring = { type = "Condition", var = "OurSoaringGround" }
special["^central projectile of owl feather%-empowered skills leaves a trail of soaring ground$"] = { mod("Evasion", "INC", 30, onSoaring), mod("Damage", "INC", 40, onSoaring, { type = "Condition", var = "FullLife" }), flag("Condition:Onslaught", onSoaring) }
special["^successfully parrying a melee hit grants (%d+)%% increased damage to your next projectile attack$"] = function(num) return { mod("Damage", "INC", num, nil, bor(ModFlag.Attack, ModFlag.Projectile), 0, { type = "Condition", var = "OurParriedMelee" }) } end
special["^successfully parrying a projectile hit grants (%d+)%% increased damage to your next melee attack$"] = function(num) return { mod("Damage", "INC", num, nil, bor(ModFlag.Attack, ModFlag.Melee), 0, { type = "Condition", var = "OurParriedProjectile" }) } end
-- Boosts: Ancestral is 30% more damage and 25% increased area for all but Strikes (theirs, two spirits that Echo it, is not counted); Vampiric 30%
-- more Physical damage and 30% of it Leeched. The setting shows that one use, not a whole fight
local function ancestral(kind)
	local up, flags = { type = "Condition", var = "OurAncestralUse" }, kind and ModFlag.Spell or ModFlag.Attack
	-- (one Boost, whether a passive or an item gives it, and the Bell is boosted as a Strike is: ourOnce.AncestralBoost in items2.lua, 27 Dec 2026)
	local out = { mod("Condition:OurItemBoosted", "FLAG", true, nil, flags, 0, up), flag("OurOnce:AncestralBoost") }
	if kind then table.insert(out[1], { type = "SkillType", skillType = kind }) end
	return out
end
special["^the next attack you use within %d+ seconds after heavy stunning a rare or unique enemy is ancestrally boosted$"] = ancestral()
special["^the next fire spell you cast yourself after using a warcry is ancestrally boosted$"] = ancestral(SkillType.Fire)
local vampiric, vampUse = { "^your strikes are vampirically boosted once every %d+ seconds$", "^your next strike skill is vampirically boosted after using a life flask$" }, { type = "Condition", var = "OurVampiricUse" }
for _, p in ipairs(vampiric) do
	local strike = { type = "SkillType", skillType = SkillType.Strike }
	special[p] = { mod("PhysicalDamage", "MORE", 30, nil, ModFlag.Attack, 0, strike, vampUse), mod("PhysicalDamageLifeLeech", "BASE", 30, nil, ModFlag.Attack, 0, strike, vampUse), mod("Condition:Empowered", "FLAG", true, nil, ModFlag.Attack, 0, strike, vampUse) }
end
tags["with boosted skills"] = { tag = { type = "Condition", varList = { "AncestrallyBoosted", "OurVampiricUse" } } }
-- which of the three Traps that broken Stealth sets off it is: a setting (the skills they set off only)
local function trap(n, name, kind, num) return mod(name, kind, tonumber(num), { type = "SkillType", skillType = SkillType.Trapped }, { type = "Condition", var = "OurTrap" .. n }) end
local traps = "^traps triggered by breaking stealth grant bonuses to the skills they trigger based on order triggered: first trap: (%d+)%% "
special[traps .. "chance for damage with hits to be lucky second trap: (%d+)%% chance for damage with hits to be lucky third trap: (%d+)%% chance for damage with hits to be lucky$"] = function(_, a, b, c)
	return { trap(1, "LuckyHitsChance", "BASE", a), trap(2, "LuckyHitsChance", "BASE", b), trap(3, "LuckyHitsChance", "BASE", c) }
end
special[traps .. "increased damage second trap: (%d+)%% increased immobilisation buildup third trap: (%d+)%% increased magnitude of non%-damaging ailments$"] = function(_, a, b, c)
	return { trap(1, "Damage", "INC", a), trap(2, "EnemyImmobilisationBuildup", "INC", b), trap(3, "EnemyShockMagnitude", "INC", c), trap(3, "EnemyChillMagnitude", "INC", c), trap(3, "EnemyFreezeBuildup", "INC", c) }
end
special["^traps triggered by breaking stealth gain bonuses based on order triggered: first trap: %+(%d+)%% surpassing chance to rearm second trap: %+(%d+)%% surpassing chance to rearm third trap: %+(%d+)%% surpassing chance to rearm$"] = function(_, a, b, c)
	return { trap(1, "TrapRearmChance", "BASE", a), trap(2, "TrapRearmChance", "BASE", b), trap(3, "TrapRearmChance", "BASE", c) }
end

-- 5i. Lines the calculator does read, but into something that counts for nothing or for the wrong one (27 Dec 2026: every passive tried in the engine).
-- These are ours first: ourMisread also keeps the calculator's stored reading of them out (Main.lua)
O.misread = {}
-- "1 second", "4 seconds": the same rule reads both
local function ours(p, f)
	for _, w in ipairs({ "second", "metre", "time", "charge" }) do p = p:gsub(w .. "s([ ,$:])", w .. "s?%1") end
	O.misread[#O.misread + 1] = p
	if f then special[p] = f end
end
-- lines the calculator reads itself since 1 Jan 2027 (#2770, #3151, #3196) where ours says more: an Attack is Ambushing in one use and not all the time you
-- are in Stealth (one setting for all of them, config.lua), Satiated has its number asked, and a Skill that cannot use a Frenzy Charge gains nothing
for _, p in ipairs({ "with ambushing skills$", "per enemy you've frozen in the past 8 seconds, up to %d+%%$", "^ambushing hits with this weapon inflict bleeding$", "^gain %d+ satiated each second while standing on blood ground$", "^you have onslaught while at maximum satiated$",
	"^skills that have consumed a frenzy charge gain %d+%% of damage as extra %a+ damage$", "^%d+%% increased chaos damage over time per %d+%% capped chaos resistance$" }) do ours(p) end
-- a Mark's effect is its Curse effect (the calculator's own table: mark_effect_+% is CurseEffect); the calculator took "effect" for a flask's
ours("^(%d+)%% increased effect of your mark skills$", function(num) return { mod("CurseEffect", "INC", num, { type = "SkillType", skillType = SkillType.Mark }), mod("MarkEffect", "INC", num, { type = "SkillType", skillType = SkillType.Mark }) } end)
ours("^(%d+)%% reduced effect of your mark skills$", function(num) return { mod("CurseEffect", "INC", -num, { type = "SkillType", skillType = SkillType.Mark }), mod("MarkEffect", "INC", -num, { type = "SkillType", skillType = SkillType.Mark }) } end)
-- "higher than": both conditions were asked for and never set
for what, p in pairs({ BleedImmune = { "bleeding", "armour than evasion rating", "ArmourOnHelmet", "EvasionOnHelmet" }, PoisonImmune = { "poison", "evasion rating than armour", "EvasionOnHelmet", "ArmourOnHelmet" } }) do
	ours("^immune to " .. p[1] .. " if equipped helmet has higher " .. p[2] .. "$", { flag(what, { type = "StatThreshold", stat = p[3], thresholdStat = p[4], thresholdPercent = 100.001 }, { type = "StatThreshold", stat = p[3], threshold = 1 }) })
end
-- the enemy's Armour is broken, not yours
ours("^projectiles pierce enemies with fully broken armour$", { mod("PierceCount", "BASE", 1, { type = "ActorCondition", actor = "enemy", var = "ArmourFullyBroken" }) })
-- no Totem gem is an Attack itself, its slam is
ours("^%+(%d+) to maximum number of summoned totems which use melee attacks$", function(num) return { mod("ActiveTotemLimit", "BASE", num, { type = "SkillType", skillType = SkillType.Melee }) } end)
ours("^(%a+) damage from hits contributes to electrocution buildup$", function(_, t) return { flag(t:gsub("^%l", string.upper) .. "CanElectrocute") } end)
-- "you've" is you, and the Companion's kill is its own
ours("^minions deal (%d+)%% increased damage if you've hit recently$", function(num) return { mod("MinionModifier", "LIST", { mod = mod("Damage", "INC", num) }, { type = "Condition", var = "HitRecently" }) } end)
ours("^companions have %d+%% chance to gain onslaught on kill$", { mod("MinionModifier", "LIST", { mod = flag("Condition:Onslaught") }, { type = "SkillType", skillType = SkillType.CreatesCompanion }, { type = "Condition", var = "OurCompanionKilled" }) })
-- how many may be out at once is in no number here (a build's own count is asked)
ours("^orb skills have %+%d+ to limit$", { flag(none("NotInCalcMaths")) })
ours("^fissure skills have %+%d+ to limit$", { flag(none("NotInCalcMaths")) })
none("EnemyElectrocuteDuration") none("EnemyJaggedGroundMagnitude") none("GloryGeneration") none("ExposureImmune")
special["^enemies standing on ignited ground take (%d+)%% increased (%a+) damage$"] = function(num, _, t) return { mod("EnemyModifier", "LIST", { mod = mod(t:gsub("^%l", string.upper) .. "DamageTaken", "INC", num, { type = "Condition", var = "OurOnIgnitedGround" }) }) } end
function ourMisread(line)
	local low = tostring(line):lower()
	return O.first(low) ~= nil
end
-- the first of them that fits: by how it begins, as there are hundreds of them and every line of the game is held against them
function O.first(low)
	if O.firstOf ~= #O.misread then
		O.firstOf, O.byStart = #O.misread, { }
		for i, p in ipairs(O.misread) do
			local a, after = p:match("^%^(%l%l%l)(.?)")
			local key = a and not after:find("[%*%+%-%?]") and a or p:find("^%^%(?%%d") and "1" or p:find("^%^%(?%[%%d") and "1" or "?"
			O.byStart[key] = O.byStart[key] or { }
			table.insert(O.byStart[key], i)
		end
	end
	local best
	for _, key in ipairs({ low:match("^%l%l%l") or low:match("^%d") and "1" or "", "?" }) do
		for _, i in ipairs(O.byStart[key] or { }) do
			if best and i > best then break end
			if low:match(O.misread[i]) then best = i break end
		end
	end
	return best and O.misread[best]
end

-- Lines of items, runes and jewels: a file of its own (27 Dec 2026)
LoadModule("Modules/OurItems", "rules", { mod = mod, flag = flag, special = special, none = none, of = of, ours = ours })
O.gear = #O.misread      -- (passives.lua, take: which rules came after this)
-- (and the skills those lines trigger)
LoadModule("Modules/OurItemSkills", "rules", { mod = mod, flag = flag, special = special, none = none, of = of, ours = ours, O = O })
LoadModule("Modules/OurItems2", "rules", { mod = mod, flag = flag, special = special, none = none, of = of, ours = ours })
LoadModule("Modules/OurMaps", "rules", { mod = mod, flag = flag, ours = ours })      -- the lines of maps

ourNoMaths = O.noMaths        -- (headless.lua unreadLines: what is read and counts for nothing is told)

-- Passives, flasks and charms: files of their own, last, so what they count is counted whatever read it before (27 Dec 2026)
do
	local lent = { mod = mod, flag = flag, special = special, names = names, none = none, of = of, ours = ours, O = O }
	LoadModule("Modules/OurPassives", "rules", lent)
	LoadModule("Modules/OurFlasks", "rules", lent)
end
-- Lines proven to change no number of a build: data/no_number.json, with the reason for each (tools/eng_patch.py writes Modules/OurNoNumber.lua
-- from it). They are read as OurNoNumber, which is not in ourNoMaths, so the page does not tell them
ourNoNumber = ourNoNumber or {}
for text, why in pairs(LoadModule("Modules/OurNoNumber")) do ourNoNumber[text] = why end
function ourNumberless(line)
	local low = StripEscapes(tostring(line)):lower():gsub("\n", " "):gsub("^•%s*", ""):gsub("%([%+%-]?[%d%.]+%-[%+%-]?[%d%.]+%)", "#"):gsub("%d+%.?%d*", "#"):gsub("%s+", " "):gsub("^ ", ""):gsub(" $", "")
	return ourNoNumber[low] or low:find("^===") and "a note of the guide, not a line of the game" or nil
end
-- "if you've used a Flask in the past 8 seconds": one that is always on cannot be used, so it alone is no use of a flask (flasks.lua)
local function usedFlask(line)
	local low = line:lower()
	local kind = low:match("used an? (%a*) ?flask in the past") or low:match("used an? (%a*) ?flask recently")
	return kind and (kind == "life" and "OurLifeFlaskNotUsed" or kind == "mana" and "OurManaFlaskNotUsed" or "OurFlaskNotUsed")
end
do
	local before = ourMisread      -- (the calculator's stored reading of such a line stays out too)
	function ourMisread(line)
		if before(line) or ourNumberless(line) ~= nil or usedFlask(line) ~= nil then return true end
		if line:lower():find("^grants %a+ %a+ affinity$") then return true end      -- (stored without the lines of its table that only our rules read)
		for _, a in ipairs(O.also) do if line:lower():match(a[1]) then return true end end
	end
end

local function sameMod(a, b)      -- (whatever it comes from)
	if type(a) ~= "table" or type(b) ~= "table" then return a == b end
	for k, v in pairs(a) do if k ~= "source" and not sameMod(v, b[k]) then return false end end
	for k in pairs(b) do if k ~= "source" and a[k] == nil then return false end end
	return true
end
local readLine
function O.parse(parseMod, line)
	local list, extra = readLine(parseMod, line)
	for _, a in ipairs(O.also) do      -- (what the rule for gear counts of such a line, beside its row: passives.lua, take)
		local caps = { line:lower():match(a[1]) }
		if caps[1] then
			local read = list and not extra      -- (its rule may read more lines than the one ours is about: then it is the only reader)
			list, extra = read and copyTable(list) or {}, nil
			local had = #list
			for _, m in ipairs(type(a[2]) == "function" and a[2](tonumber(caps[1]), unpack(caps)) or copyTable(a[2])) do
				local twice = read and m.name == "OurNoNumber"
				for i = 1, had do twice = twice or sameMod(list[i], m) end
				if not twice then list[#list + 1] = m end
			end
		end
	end
	local never = usedFlask(line)
	if never then for _, m in ipairs(list or {}) do m[#m + 1] = { type = "Condition", var = never, neg = true } end end
	if ourNumberless(line) then
		local counts = false
		for _, m in ipairs(list and not extra and list or {}) do if not O.noMaths[m.name] then counts = true end end
		if not counts then return { flag("OurNoNumber") } end
	end
	return list, extra
end
function readLine(parseMod, line)
	local low = line:lower()
	local p = O.first(low)
	if p then      -- (ours at once: the calculator's longer pattern would win again)
		local caps = { low:match(p) }
		local f = special[p]
		if caps[1] and f then
			return type(f) == "function" and f(tonumber(caps[1]), unpack(caps)) or copyTable(f)
		end
	end
	local list, extra
	if not p then list, extra = engTry(parseMod, line) end      -- (one marked as ours with no rule of its own is read with our words laid over the calculator's: below)
	if list and not extra then
		return list, extra
	end
	local l2, e2 = withOurs(engTry, parseMod, line)
	if l2 and not e2 then
		return l2, e2
	end
	local changed = low
	for _, r in ipairs(O.rewrites) do
		changed = changed:gsub(r[1], r[2])
	end
	if changed ~= low then
		l2, e2 = withOurs(engTry, parseMod, changed)
		if l2 and not e2 then
			return l2, e2
		end
	end
	return list, extra
end

return O
