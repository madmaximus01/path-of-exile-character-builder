-- Skills that fire by themselves (27 Dec 2026): what the calculator had no rate for, so they counted 0 though their text says they deal damage,
-- and the skills that lines of items trigger. tools/eng_patch.py copies this file to Modules/OurItemSkills.lua; loaded three times:
-- "pace" from Modules/CalcTriggers.lua (how often each fires), "rules" from rules.lua (the lines) and "config" from config.lua (what is asked).
-- A rate comes from the skill's own numbers where they say one. What only the player knows is asked, and left empty it counts for nothing.
local mode, L = ...

-- Minions that the calculator calls but has no numbers for: the game's own tables (MonsterVarieties, GrantedEffects, 27 Dec 2026)
if mode == "minions" then
	local ST = SkillType
	-- each skill: its name, types, seconds a use, Critical Hit chance, the kind of damage and how much (BaseEffectiveness, its growth), cooldown
	local function spell(id, name, time, crit, kind, base, grows, growth, flags, cooldown, constant)
		local types = { [ST.Spell] = true, [ST.Hit] = true, [ST.AttackInPlace] = true }
		if flags.area then types[ST.Area] = true end
		if flags.chaining then types[ST.Chains] = true end
		flags.spell = true
		L.skills[id] = { name = name, hidden = true, skillTypes = types, castTime = time, qualityStats = { }, levels = { [1] = { critChance = crit, levelRequirement = 0, cooldown = cooldown, storedUses = cooldown and 1 or nil } },
			statSets = { [1] = { label = name, baseEffectiveness = base, incrementalEffectiveness = grows, damageIncrementalEffectiveness = growth, statDescriptionScope = "skill_stat_descriptions",
				baseFlags = flags, constantStats = constant or { }, stats = { "spell_minimum_base_" .. kind .. "_damage", "spell_maximum_base_" .. kind .. "_damage", flags.area and "is_area_damage" or nil },
				notMinionStat = { "spell_minimum_base_" .. kind .. "_damage", "spell_maximum_base_" .. kind .. "_damage" },
				levels = { [1] = { 0.80000001192093, 1.2000000476837, statInterpolation = { 3, 3, }, actorLevel = 1, }, } } } }
	end
	spell("LightlessStalkerArc", "Haunting Bolt", 2, 11, "physical", 3.25, 0.25, 0.03449999913573265, { chaining = true }, nil, { { "number_of_chains", 4 } })
	spell("LightlessStalkerEyeBlast", "Eye Blast", 1, 11, "physical", 5, 0.25, 0.03799999877810478, { area = true })
	spell("LightlessStalkerGazePlayerMinion", "Abyssal Deconstruction", 1, 11, "physical", 1, 0.25, 0.04149999842047691, { area = true }, 10, { { "active_skill_base_area_of_effect_radius", 55 }, { "active_skill_base_secondary_area_of_effect_radius", 10 } })
	spell("GSPhantasmalEyeBeamPlayerMinion", "Eye Beam", 1, 11, "physical", 1.0499999523162842, 0.25, 0.03449999913573265, { area = true })
	spell("GSGhorrMinionWither", "Withering Burst", 1, 5, "physical", 1, 0.12999999523162842, 0.008200000040233135, { }, nil, { { "withered_on_hit_for_2_seconds_%_chance", 100 } })
	spell("GSBaronWolfSummonDeathExplodeMinion", "Explosion on Death", 1, 0, "cold", 40, 0.10000000149011612, 0.017500000074505806, { area = true }, nil, { { "active_skill_area_of_effect_+%_final", 25 } })
	L.skills.MPAKalguuranManifestation = { name = "Basic Attack", hidden = true, skillTypes = { [ST.Attack] = true, [ST.Hit] = true, [ST.RangedAttack] = true, [ST.Projectile] = true, [ST.ProjectilesFromUser] = true, [ST.Triggerable] = true, [ST.AttackInPlace] = true },
		castTime = 1, qualityStats = { }, levels = { [1] = { levelRequirement = 0, }, },
		statSets = { [1] = { label = "Basic Attack", baseEffectiveness = 1, incrementalEffectiveness = 0.054999999701977, statDescriptionScope = "skill_stat_descriptions", baseFlags = { attack = true, projectile = true }, stats = { "base_is_projectile" },
			levels = { [1] = { baseMultiplier = 1.5, actorLevel = 1, }, } } } }
	local function minion(id, by, name, limit, life, damage, time, category, skillList, spread, tags)
		L.minions[id] = { name = name, monsterTags = tags or { "Unarmed_onhit_audio", }, life = life, baseDamageIgnoresAttackSpeed = true, fireResist = 0, coldResist = 0, lightningResist = 0, chaosResist = 0,
			companionFireResist = 0, companionColdResist = 0, companionLightningResist = 0, companionChaosResist = 0, damage = damage, damageSpread = spread or 0.2, attackTime = time, attackRange = 8, accuracy = 1, critChance = 5,
			limit = limit, baseMovementSpeed = 37, spectreReservation = 50, companionReservation = 30, monsterCategory = category, spawnLocation = { }, skillList = skillList, modList = { } }
		if by then L.skills[by].minionList = { id } end
	end
	minion("OurPackWerewolf", "WerewolfPackPlayer", "Werewolf", "OurWerewolfLimit", 1.05, 1.05, 1.17, "Beast", { "MeleeAtAnimationSpeed", "GSBaronWolfSummonDeathExplodeMinion", "MAASBaronEndgameBasic" })
	minion("OurLightlessStalker", "LightlessStalkerPlayer", "Lightless Stalker", nil, 1, 1, 1, "Demon", { "LightlessStalkerArc", "LightlessStalkerEyeBlast", "LightlessStalkerGazePlayerMinion" })
	minion("OurFoulEye", "LightlessStalkerEyeSummonPlayer", "Foul Eye", "OurFoulEyeLimit", 0.7, 0.7, 1, "Demon", { "GSPhantasmalEyeBeamPlayerMinion" })
	minion("OurVerisiumManifestation", "TriggeredManifestRunePlayer", "Verisium Manifestation", "OurManifestationLimit", 0.25, 0.7, 1, "Construct", { "MPAKalguuranManifestation" })
	minion("OurHusk", "RaiseHuskPlayer", "Husk", "OurHuskLimit", 0.7, 0.75, 1.25, "Undead", { "MinionMeleeStep" }, 0.3)
	minion("OurBloatfly", "CovenantOfGhorrPlayer", "Bloatfly", "OurBloatflyLimit", 1, 0.67, 1, "Construct", { "GSGhorrMinionWither" })
	-- The Mist Raven of The Auspex, and its Command Mirror Breaker (300% and 1000% of its damage; 12 seconds between two Commands)
	local function dive(id, name, base, cooldown, stats, radius)
		L.skills[id] = { name = name, hidden = true, skillTypes = { [ST.Attack] = true, [ST.Hit] = true, [ST.Area] = true, [ST.Cooldown] = cooldown and true or nil }, castTime = 1, qualityStats = { },
			levels = { [1] = { baseMultiplier = base, levelRequirement = 0, cooldown = cooldown, storedUses = cooldown and 1 or nil } },
			statSets = { [1] = { label = name, incrementalEffectiveness = 0.054999999701977, statDescriptionScope = "skill_stat_descriptions", baseFlags = { attack = true, area = true },
				constantStats = { { "active_skill_base_physical_damage_%_to_convert_to_chaos", 70 }, radius }, stats = stats, levels = { [1] = { actorLevel = 1, }, } } } }
	end
	dive("MistRavenDriveByAttack", "Drive-by", 3, nil, { "is_area_damage" })
	dive("MistRavenCommandDiveBomb", "Mirror Breaker", 10, 12, { "is_area_damage", "is_commandable_skill" }, { "active_skill_base_area_of_effect_radius", 25 })
	minion("OurMistRaven", "SummonMistRavenPlayer", "Mist Raven", nil, 1.5, 1.5, 1, "Beast", { "MistRavenDriveByAttack", "MistRavenCommandDiveBomb" })
	L.skills.BeetleSwarmPlayer.minionList = { "BeetleMinion" }
	L.skills.TriggeredSkitteringStoneOnSlamPlayer.minionList = { "SkitteringStone" }
	L.skills.TriggeredSkitteringStoneOnSlamPlayer.statSets[1].statMap = { ["minion_1%_damage_+%_per_X_player_strength"] = {
		L.mod("MinionModifier", "LIST", { mod = L.mod("Damage", "INC", nil, 0, 0, { type = "PerStat", stat = "Str", actor = "parent" }) }) } }

	-- Skills the game has and the calculator does not: the plain attacks with a flail or axe (the same numbers as with a mace, level for level)
	for id, x in pairs({ MeleeFlailPlayer = { "Melee1HMacePlayer", "Flail Strike", "Flail" }, Melee1HAxePlayer = { "Melee1HMacePlayer", "Axe Slash", "One Hand Axe" },
		MeleeAxeAxePlayer = { "MeleeMaceMacePlayer", "Axe Slash", "One Hand Axe" }, Melee2HAxePlayer = { "Melee1HMacePlayer", "Axe Slash", "Two Hand Axe" } }) do
		local s = copyTable(L.skills[x[1]])
		s.name, s.baseTypeName, s.weaponTypes, s.statSets[1].label = x[2], x[2], { [x[3]] = true }, x[2]
		L.skills[id] = s
	end
	-- Untether (The Master's Reach): the seed's explosion
	local levels, sets = { }, { }
	for i, was in pairs(L.skills.MeleeUnarmedPlayer.levels) do
		levels[i] = { critChance = 13, levelRequirement = was.levelRequirement, cost = { Mana = 0 } }
		sets[i] = { 0.80000001192093, 1.2000000476837, statInterpolation = { 3, 3, }, actorLevel = L.skills.MeleeUnarmedPlayer.statSets[1].levels[i].actorLevel }
	end
	L.skills.AbyssalLivingBomb = { name = "Untether", baseTypeName = "Untether", fromItem = true, color = 4, qualityStats = { { "active_skill_base_area_of_effect_radius", 0.2, { } } }, castTime = 0.6,
		skillTypes = { [ST.Spell] = true, [ST.Hit] = true, [ST.Area] = true, [ST.Totemable] = true, [ST.AreaSpell] = true, [ST.Limit] = true, [ST.Physical] = true, [ST.UsableWhileMoving] = true, [ST.Duration] = true, [ST.Triggerable] = true, [ST.Cascadable] = true },
		levels = levels, statSets = { [1] = { label = "Untether", baseEffectiveness = 4, incrementalEffectiveness = 0.17000000178814, damageIncrementalEffectiveness = 0.010599999688566, statDescriptionScope = "skill_stat_descriptions",
			baseFlags = { spell = true, area = true, duration = true }, constantStats = { { "base_skill_effect_duration", 6000 }, { "active_skill_base_area_of_effect_radius", 21 } },
			stats = { "spell_minimum_base_physical_damage", "spell_maximum_base_physical_damage", "is_area_damage" }, levels = sets } } }
	-- Dark Pact: "Sacrifices 13% of Minion's life to deal that much Chaos damage"
	local pact, own = { }, { }
	for i, was in pairs(levels) do
		pact[i] = { 0.80000001192093, 1.2000000476837, statInterpolation = { 3, 3, }, actorLevel = sets[i].actorLevel }
		own[i] = { critChance = 7, levelRequirement = was.levelRequirement, cost = { Mana = 0 } }
	end
	L.skills.DarkPactPlayer = { name = "Dark Pact", baseTypeName = "Dark Pact", color = 3, qualityStats = { { "skeletal_chains_aoe_%_health_dealt_as_chaos_damage", 0.125, { } } }, castTime = 0.7,
		skillTypes = { [ST.Spell] = true, [ST.Hit] = true, [ST.Totemable] = true, [ST.Area] = true, [ST.Triggerable] = true, [ST.Multicastable] = true, [ST.Chaos] = true, [ST.Unleashable] = true, [ST.AreaSpell] = true, [ST.Nova] = true, [ST.UsableWhileMoving] = true },
		levels = own, statSets = { [1] = { label = "Dark Pact", baseEffectiveness = 0.63999998569489, incrementalEffectiveness = 0.12999999523163, damageIncrementalEffectiveness = 0.0082000000402331, statDescriptionScope = "skill_stat_descriptions",
			baseFlags = { spell = true, area = true }, constantStats = { { "active_skill_base_area_of_effect_radius", 25 }, { "skeletal_chains_aoe_%_health_dealt_as_chaos_damage", 13 } },
			stats = { "spell_minimum_base_chaos_damage", "spell_maximum_base_chaos_damage", "is_area_damage" }, levels = pact } } }
	-- the Guided Shrines of Guiding Palm: a meteor, a bolt or a shard, by your level ("pace" below); nothing of yours changes them
	for k, name in pairs({ Fire = "Guided Meteoric Shrine", Cold = "Guided Freezing Shrine", Lightning = "Guided Tempest Shrine" }) do
		L.skills["OurShrine" .. k] = { name = name, fromItem = true, color = 4, qualityStats = { }, castTime = 1,
			skillTypes = { [ST.Hit] = true, [ST.Triggerable] = true, [ST.Triggered] = true, [ST.InbuiltTrigger] = true, [ST.Spell] = true, [ST[k]] = true, [ST.AttackInPlace] = true },
			levels = { [1] = { critChance = 0, levelRequirement = 0 } },
			statSets = { [1] = { label = name, incrementalEffectiveness = 0, statDescriptionScope = "skill_stat_descriptions", baseFlags = { spell = true }, stats = { }, levels = { [1] = { actorLevel = 1 } } } } }
	end
	return
end

-- their gems, for the rows of the page (after Data/Gems.lua is read)
if mode == "gems" then
	local function gem(id, skill, name)
		local key = "Metadata/Items/Gem/SkillGem" .. id
		local g = copyTable(L["Metadata/Items/Gems/SkillGemPlayerDefault1HMace"])
		g.name, g.baseTypeName, g.gameId, g.variantId, g.grantedEffectId, g.weaponRequirements = name, name, key, id, skill, nil
		L[key] = g
		return g
	end
	local d = gem("DarkPact", "DarkPactPlayer", "Dark Pact")
	d.gemType, d.tagString, d.tags = "Spell", "Spell, Minion, AoE, Chaos, Nova", { grants_active_skill = true, spell = true, minion = true, area = true, chaos = true }
	L["Metadata/Items/Gem/SkillGemDarkPact"], L["Metadata/Items/Gems/SkillGemDarkPact"], d.gameId = nil, d, "Metadata/Items/Gems/SkillGemDarkPact"
	gem("PlayerDefaultUnarmed", "MeleeUnarmedPlayer", "Punch")
	gem("PlayerDefaultFlail", "MeleeFlailPlayer", "Flail Strike")
	gem("PlayerDefault1HAxe", "Melee1HAxePlayer", "Axe Slash")
	gem("PlayerDefaultAxeAxe", "MeleeAxeAxePlayer", "Axe Slash")
	gem("PlayerDefault2HAxe", "Melee2HAxePlayer", "Axe Slash")
	local u = gem("AbyssalLivingBomb", "AbyssalLivingBomb", "Untether")
	u.gemType, u.tagString, u.tags = "Spell", "Spell, AoE, Physical, Duration", { grants_active_skill = true, spell = true, area = true, physical = true, duration = true }
	-- supports the game has and the calculator does not (their skills: gemwords.lua "map")
	local function support(id, skill, name, tier, str, dex, tags)
		local g = copyTable(L["Metadata/Items/Gems/SkillGemSecondWindSupport"])
		g.name, g.gameId, g.variantId, g.grantedEffectId, g.gemFamily, g.Tier, g.reqStr, g.reqDex, g.tagString = name, id, name:gsub(" ", "") .. "Support", skill, name, tier, str, dex, tags
		L[id] = g
	end
	support("Metadata/Items/Gem/SupportGemBreakEndurance", "SupportArmourBreakPlayer", "Break Endurance", 2, 100, 0, "")
	support("Metadata/Items/Gem/SupportGemToxicResidue", "SupportToxicResiduePlayer", "Toxic Residue", 3, 0, 100, "Projectile, Chaos")
	support("Metadata/Items/Gems/SupportGemScatteredFragments", "SupportScatteredFragmentsPlayer", "Scattered Fragments", 5, 0, 100, "Projectile")
	return
end

-- Skills of worn items that set themselves off count in Full DPS without a row of their own. byLevel: the item's line says no level, so it is the
-- highest your own level lets you use
if mode == "granted" then
	local byLevel = { TriggeredBloodNovaFromLifeFlaskPlayer = 1, TriggeredToxicPustuleOnPoisonPlayer = 1, TriggeredFleshChunksOnKillPlayer = 1, TriggeredImpalingBladeOnStunPlayer = 1, TriggeredIceFragmentsOnHitPlayer = 1,
		TriggeredElementalDischargeOnConsumeIgnitePlayer = 1, TriggeredBoneShrapnelOnPinPlayer = 1, TriggeredAcceleratedGrowthOnDrenchPlayer = 1, TriggeredMoonbeamFromPowerChargePlayer = 1, TriggeredCraterFromEnduranceChargePlayer = 1,
		TriggeredBuriedBladeFromFrenzyChargePlayer = 1, TriggeredSkitteringStoneOnSlamPlayer = 1, EngulfedInDarknessFromHitWithChaosSkillsPlayer = 1, TriggeredSandDiskBloodGroundPlayer = 1 }
	return function(granted, group, groups, character)
		local effect = data.skills[granted.skillId]
		if not granted.sourceItem or not effect then return end
		if byLevel[granted.skillId] then
			for i = 20, 1, -1 do
				if effect.levels[i] and (effect.levels[i].levelRequirement or 0) <= character then granted.level = i break end
			end
		end
		if group.includeInFullDPS ~= nil or not effect.skillTypes[SkillType.Triggered] then return end
		-- (a row of the player's own for the same skill is the one that counts, and two items with the same line are one skill)
		for _, o in ipairs(groups) do
			local first = o.gemList and o.gemList[1]
			if o ~= group and o.enabled and o.includeInFullDPS and first and (first.skillId == granted.skillId or first.gemData and first.gemData.grantedEffectId == granted.skillId) then return end
		end
		group.includeInFullDPS = true
	end
end

-- Second parts of a skill that count once the player says they happen (27 Dec 2026): what is asked, and which parts it is about. Read by "pace" (Full
-- DPS adds them) and by "config" (the settings). A row: how it is asked ("check", "count": how many hit with each use, "each": how many hit each second),
-- its name, the question, the skills { name, id, part, most, with }, the help. with: another count that it is multiplied by
local sword = { { "Sword Slash", "Melee1HSwordPlayer" }, { "Sword Slash", "MeleeSwordSwordPlayer" }, { "Sword Slash", "MeleeSwordShieldPlayer" }, { "Sword Slash", "Melee2HSwordPlayer" } }
local function swords(part, ...) local t = { ... } for _, x in ipairs(sword) do t[#t + 1] = { x[1], x[2], part } end return t end
local askedParts = {
	{ "check", "OurBlastToo", "Does the explosion also hit the enemy your Projectile struck?", { { "Fireball", "FireballPlayer", 2 }, { "Firebolt", "FireboltPlayer", 2 }, { "Explosive Shot", "ExplosiveShotPlayer", 2 },
		{ "Ember Fusillade", "EmberFusilladePlayer", 2 }, { "Ember Fusillade", "UniqueDuskVigilTriggeredBlazingClusterPlayer", 2 }, { "His Scattering Calamity", "ScatteringCalamityPlayer", 2 }, { "Bonestorm", "BonestormPlayer", 2 }, { "Detonating Arrow", "DetonatingArrowPlayer", 2 } },
		"The Projectile and its explosion are two Hits. The game does not say whether one enemy takes both. Off: only the Projectile is counted." },
	{ "check", "OurEndBlast", "Does it end and explode beside the enemy?", { { "Frostbolt", "FrostboltPlayer", 2 }, { "Plasma Blast", "PlasmaBlastPlayer", 2 }, { "Liberator's Chariot", "MountedChargePlayer", 2 } },
		"Frostbolt and Plasma Blast explode when they strike a wall, the Chariot where its charge ends. Off: that explosion counts for nothing." },
	{ "check", "OurWhirlCollapse", "Do you make each Whirlwind collapse on the enemy?", { { "Whirlwind Lance", "WhirlwindLancePlayer", 2 }, { "Whirling Slash", "WhirlingSlashPlayer", 2 } },
		"Whirlwind Lance's collapses when you enter it, Whirling Slash's when you leave it. Off: the collapse counts for nothing." },
	{ "check", "OurEachPrimed", "Is the enemy Primed for Stun each time you use it?", { { "Boneshatter", "BoneshatterPlayer", 2 }, { "Wing Blast", "WingBlastPlayer", 2 } },
		"It then Heavy Stuns and releases a shockwave. An enemy is not Primed again for a while, so this shows those moments and not a whole fight. Off: the shockwave counts for nothing." },
	{ "check", "OurEachParried", "Is the enemy Parried each time you use it?", { { "Disengage", "DisengagePlayer", 2 }, { "Engage", "EngagePlayer", 2 }, { "Fangs of Frost", "FangsOfFrostPlayer", 2 },
		{ "Bloodied Blade", "ChannelledBloodiedBladePlayer", 2 }, { "Gladiator's Prowess", "GladiatorsProwessPlayer", 2 } }, "It Consumes the Parried Debuff and causes an explosion. Off: that explosion counts for nothing." },
	{ "check", "OurEachFrenzy", "Do you have a Frenzy Charge to spend on each use?", { { "Glacial Lance", "GlacialLancePlayer", 2 }, { "Spear Throw", "SpearThrowPlayer", 2 }, { "Sand Scour", "ChannelledSandScourPlayer", 2 },
		{ "Gladiator's Prowess", "GladiatorsProwessPlayer", 3 }, { "Bloodied Blade" } }, "The Charge adds an explosion or Sand Disks to that use. Off: they count for nothing." },
	{ "check", "OurEachFrozen", "Is the enemy Frozen each time you use it?", { { "Fragmentation Rounds", "FragmentationRoundsPlayer", 2 }, { "Tasalio's Charge", "TasaliosChargePlayer", 2 }, { "Tasalio's Charge", "TasaliosChargePlayer", 3 },
		{ "Concussive Trap", "ConcussiveTrapPlayer", 2 }, { "Snipe", "SnipePlayer", 3 } }, "It Consumes the Freeze and causes a Cold explosion. On shows those moments and not a whole fight. Off: that explosion counts for nothing." },
	{ "check", "OurEachShocked", "Is the enemy Shocked each time you use it?", { { "Siphoning Strike", "SiphoningStrikePlayer", 2 }, { "Primal Strikes", "PrimalStrikesPlayer", 2 }, { "Shockchain Arrow", "ShockchainArrowPlayer", 2 },
		{ "Shockburst Shards", "ShockburstShardsPlayer", 2 } }, "It then causes shockwaves, pulses or spirits as well. Off: they count for nothing." },
	{ "check", "OurEachBleeding", "Is the enemy Bleeding each time you use it?", { { "Blood Hunt", "BloodHuntPlayer", 2 }, { "Haemorrhage", "HaemorrhagePlayer", 3 } }, "It then causes an explosion as well. Off: that explosion counts for nothing." },
	{ "check", "OurEachMarked", "Is the enemy Marked each time you use it?", { { "Cross Slash", "WolfCrossSlashPlayer", 2 } }, "Hitting it with both gouges Activates the Mark and causes another shockwave. Off: that shockwave counts for nothing." },
	{ "check", "OurEachKill", "Does each use kill a weak enemy beside this one?", { { "Crushing Fear", "CrushingFearPlayer", 2 }, { "Detonate Living", "DetonateLivingPlayer", 2 } }, "The one that dies causes an explosion. Off: that explosion counts for nothing." },
	{ "check", "OurHeavyPoison", "Is the enemy heavily Poisoned each time you use it?", { { "Viper's Bite", "VipersBitePlayer", 2 } }, "Its Necrotic Poison then lures a serpent that Hits twice. Off: the serpent counts for nothing." },
	{ "check", "OurCloudMade", "Is the enemy Poisoned each time you use it?", { { "Acidic Concoction", "AcidicConcoctionPlayer", 2 } }, "It then leaves a cloud of Poisonous gas. Off: the cloud counts for nothing." },
	{ "check", "OurSpearheadsSet", "Do you set off its Spearheads with a Detonator Skill?", { { "Rapid Assault", "RapidAssaultPlayer", 3 } }, "Each use leaves one in the enemy. Off: their explosions count for nothing." },
	{ "check", "OurColdSpent", "Do you have a Cold Infusion to spend on each use?", { { "Firestorm", "FirestormPlayer", 2 }, { "Frost Darts", "FrostDartsPlayer", 2 } }, "Firestorm then rains Ice Bolts as well, and Frost Darts explode. Off: these count for nothing." },
	{ "check", "OurLightningSpent", "Do you have a Lightning Infusion to spend on each use?", { { "Firestorm", "FirestormPlayer", 3 }, { "Ember Fusillade", "EmberFusilladePlayer", 3 }, { "Ember Fusillade", "UniqueDuskVigilTriggeredBlazingClusterPlayer", 3 }, { "Frost Wall", "FrostWallPlayer", 2 } },
		"Firestorm then causes Lightning Bolts as well, Ember Fusillade beams and Frost Wall another explosion. Off: these count for nothing." },
	{ "check", "OurFireSpent", "Do you have a Fire Infusion to spend on each use?", { { "Ball Lightning", "BallLightningPlayer", 2 }, { "Ball Lightning", "BallLightningPlayer", 3 }, { "Incinerate", "IncineratePlayer", 2 } },
		"Ball Lightning then explodes and both leave Ignited Ground. Off: these count for nothing." },
	{ "stance", "OurFromReady", nil, swords(2, { "Haemorrhage" }) },
	{ "stance", "OurFromBlood", nil, swords(3, { "Cyclone", "CyclonePlayer", 3 }, { "Arctic Cyclone", "ArcticCyclonePlayer", 3 }, { "Worldcutter", "WorldcutterPlayer", 2 }, { "Blade Plunge", "BladePlungePlayer", 4 }) },
	{ "stance", "OurFromSand", nil, swords(4, { "Cyclone", "CyclonePlayer", 2 }, { "Arctic Cyclone", "ArcticCyclonePlayer", 2 }, { "Worldcutter", "WorldcutterPlayer", 3 }, { "Blade Plunge", "BladePlungePlayer", 5 }) },
	{ "check", "OurSpikeToo", "Does the last spike of the wave hit the enemy?", { { "Glacial Cascade", "GlacialCascadePlayer", 2 } }, "The wave is 4.8 metres long and the spike is at its end. Off: the spike counts for nothing." },
	{ "check", "OurOrbNear", "Does the enemy stand right beside the Solar Orb?", { { "Solar Orb", "SolarOrbPlayer", 2 } }, "Within 1 metre it is Ignited. Off: that Ignite counts for nothing." },
	{ "check", "OurSquallsStay", "Do the small squalls stay on the enemy?", { { "Perfect Squall", "PerfectSquallPlayer", 3 } }, "The large squall bursts into 5 small ones, which together hit an enemy once every 0.66 seconds. Off: they count for nothing." },
	{ "check", "OurJaggedThere", "Does the enemy stand on Jagged Ground?", { { "Shockwave Totem", "ShockwaveTotemQuakePlayer", 2 }, { "Shockwave Slam" } }, "The Totem's Slam makes it erupt, but the Totem cannot make it: another Skill has to. Off: the eruptions count for nothing." },
	{ "count", "OurPieces", "# of the smaller pieces of each use that hit the enemy:", { { "Molten Blast", "MoltenBlastPlayer", 2, 8 }, { "Ice Shot", "IceShotPlayer", 2, 7 }, { "Cluster Grenade", "ClusterGrenadePlayer", 2, 18 },
		{ "Cluster Trap", "ClusterTrapPlayer", 2, 15 }, { "Freezing Trap", "FreezingTrapPlayer", 2, "freezing_trap_number_of_secondary_explosions" }, { "Starborn Onslaught", "StarbornOnslaughtPlayer", 2, "empyrean_descent_number_of_explosions" }, { "Lightning Arrow", "LightningArrowPlayer", 2, 4 },
		{ "Galvanic Rounds", "GalvanicRoundsPlayer", 2, 1 }, { "Lightning Spear", "LightningSpearPlayer", 2, 5 }, { "Fireball", "FireballPlayer", 3, 12 }, { "Explosive Concoction", "ExplosiveConcoctionPlayer", 2, "explosive_concoction_number_of_secondary_projectiles" },
		{ "Volcano", "VolcanoPlayer", 2, 5 }, { "Frost Darts", "FrostDartsPlayer", 3, 9 }, { "Forge Hammer", "ForgeHammerPlayer", 2, 5 }, { "Grim Pillars", "GrimPillarsPlayer", 2, "grim_pillars_number_of_pillars_to_create" }, { "Glacial Bolt", "GlacialBoltPlayer", 2, 2 },
		{ "Ice Shards", "IceShardsPlayer", 2, 1 }, { "Sunder", "SunderPlayer", 2, 7 }, { "Falling Thunder", "FallingThunderPlayer", 2, 30 }, { "Concussive Trap", "ConcussiveTrapPlayer", 3, 3 },
		{ "Gathering Storm", "GatheringStormPlayer", 3, 10 }, { "Maligaro's Extraction", "MaligarosPerfectionPlayer", 2, 50 }, { "Stampede", "StampedePlayer", 3, 10, "OurStampedes" } },
		"Shrapnel, shards, beams, bolts, fissures, shockwaves or small bombs that the first Hit sends out, no more than the Skill makes. How many reach one enemy the game does not say. Left empty, they count for nothing." },
	{ "count", "OurVolleyBolts", "# of its bolts that hit the enemy when you set it off:", { { "Storm Lance", "StormLancePlayer", 4, 16 }, { "Stormblast Bolts", "StormblastBoltsPlayer", 2, 3 } },
		"Storm Lance fires 16 bolts when it is Detonated, and each shot of Stormblast Bolts leaves 3 to set off. Counted once for each use. Left empty, they count for nothing." },
	{ "each", "OurStampedes", "Charges of Stampede you end beside the enemy each second:", { { "Stampede", "StampedePlayer", 2 } }, "Each ends with a leaping Slam. 0.5 is one every 2 seconds. Left empty, the Slam counts for nothing." },
	{ "each", "OurBladesBurst", "Buried Blades of Blade Plunge that explode on the enemy each second:", { { "Blade Plunge", "BladePlungePlayer", 2 } }, "All of them explode when you stop Channelling. Left empty, the explosions count for nothing." },
	{ "each", "OurVortexHits", "Hits of your orbiting blades on the enemy each second:", { { "Blade Vortex", "BladeVortexPlayer", 2 } }, "Each Impale you Extract makes a blade, which is gone after 9 Hits. Left empty, the blades count for nothing." },
	{ "each", "OurVines", "Vines of Entangle that attach to the enemy each second:", { { "Entangle", "EntanglePlayer", 2, 3 } }, "3 at most, each for up to 1 second, and 3 more from Overgrown fissures. Left empty, the Vines count for nothing." },
	{ "count", "OurChargedBlades", "# of charged Buried Blades beside the enemy:", { { "Buried Blade", "TriggeredBladePillarPlayer", 2, 12 }, { "Buried Blade", "TriggeredBladePillarPlayerHighLimit", 2, 17 },
		{ "Blade Eruption", "TriggeredBladePillarOnHitPlayer", 2, 12 }, { "Blades of the Blackguard", "WeaponmasterTriggeredBladePillarPlayer", 2, 12 } },
		"A Lightning beam charges a blade for 4 seconds, and it then zaps every 0.8 seconds. Left empty, the zaps count for nothing." },
}

if mode == "pace" then
	local floor, ceil, min, max, huge = math.floor, math.ceil, math.min, math.max, math.huge
	local paces, own = {}, {}

	-- all a rate can ask for. X.s: the skill, X.env, X.out: its numbers so far
	local function tools(env, actor)
		local X = { env = env, actor = actor, s = actor.mainSkill, out = actor.output }
		local s = X.s
		function X.asked(name) return env.modDB:Sum("BASE", nil, "Multiplier:Our" .. name) end
		function X.on(name) return env.modDB:Flag(nil, "Condition:Our" .. name) end
		-- a number of a skill's own text, at its level and quality
		function X.stat(name, skill, part)
			local e = (skill or s).activeEffect
			local set = e.grantedEffect.statSets[part or 1]
			return set and calcLib.ourHasStat(e.grantedEffect, set, name) and calcLib.buildSkillInstanceStats(e, e.grantedEffect, set, env.useAltGemQualityStats)[name] or 0
		end
		-- how often its own cooldown lets it fire (its stored uses do not matter in the long run)
		function X.most(skill)
			local o = skill or s
			local cooldown = calcSkillCooldown(o.skillModList or o.baseSkillModList, o.skillCfg, o.skillData)
			return cooldown and cooldown > 0 and 1 / cooldown or huge
		end
		function X.lasts(skill) local o = skill or s return calcSkillDuration(o.skillModList or o.baseSkillModList, o.skillCfg, o.skillData, env, env.enemyDB) end
		function X.part() local e = s.activeEffect return (env.mode == "CALCS" and e.statSetCalcs or e.statSet or {}).index or 1 end
		-- another skill of the same gem
		function X.with(id)
			for _, o in ipairs(env.player.activeSkillList) do
				if o.activeEffect.grantedEffect.id == id and o.socketGroup == s.socketGroup then return o end
			end
		end
		-- the build's skill whose Hits come most often: "hit", "crit" (only Critical Hits) or "use" (each use, hit or not). Not one that only comes with
		-- the weapon and has no row, such as Mace Strike, and not another part of this very gem
		function X.source(cond, what, own)
			local best, rate, data = nil, 0, nil
			for _, o in ipairs(env.player.activeSkillList) do
				local g = o.socketGroup
				local gem = o.activeEffect.srcInstance
				if o ~= s and (own or not gem or gem ~= s.activeEffect.srcInstance) and (not g or not g.source or g.includeInFullDPS) and (own or not paces[o.activeEffect.grantedEffect.id]) and (what == "use" and L.isUse or L.isHit)(env, o, cond, what ~= "use" and nil or true, true) then
					local d = L.data(env, o)
					local r = d and (what == "use" and d.Speed or d.HitSpeed or d.Speed) or 0
					if what ~= "use" then r = r * (d and (what == "crit" and (d.CritChance or 0) or d.HitChance) or 100) / 100 end
					if d and r > rate then best, rate, data = o, r, d end
				end
			end
			return rate, best, data
		end
		X.power = L.power(env)
		return X
	end
	-- a skill with a rate of its own: work(X) gives it, the skill that sets it off, and what it is called
	local function pace(id, work)
		paces[id] = { triggerHandler = function(env, actor)
			local X = tools(env, actor)
			local s = X.s
			local rate, from = work(X)
			if rate == false then return end      -- (used by hand, at its own speed)
			rate = rate or 0
			if rate ~= rate or rate == huge then rate = 0 end
			s.ourRate = rate
			if s.skillTypes[SkillType.Triggered] then s.skillData.triggered, s.skillData.triggerRate = true, rate end
			if from then
				L.mods(s, from)
				s.skillData.triggerSourceUUID = cacheSkillUUID(from, env)
				s.infoMessage = "Set off by " .. from.activeEffect.grantedEffect.name
			end
			X.out.SkillTriggerRate = rate
			if actor.breakdown then actor.breakdown.SkillTriggerRate = { string.format("%.3f ^8per second%s", rate, from and " (" .. from.activeEffect.grantedEffect.name .. ")" or "") } end
		end }
	end
	-- asked per second, no more often than the cooldown
	local function asked(id, name, times) pace(id, function(X) return min(X.asked(name) * (times or 1), X.most()) end) end

	local function has(t) return function(o) return o.skillTypes[t] end end
	local melee = function(o) return o.skillTypes[SkillType.Attack] and o.skillTypes[SkillType.Melee] end
	local strike = function(o) return melee(o) and not o.skillTypes[SkillType.Slam] end
	-- (the weapon in the main hand decides whether an Attack is Unarmed)
	local function unarmed(X) return function(o) local w = X.env.player.weaponData1 return melee(o) and w and (w.type == "None" or w.type == "Unarmed") end end
	local function deals(...)
		local kinds = { ... }
		return function(out)
			for _, k in ipairs(kinds) do
				if (out[k .. "HitAverage"] or 0) + (out.MainHand and out.MainHand[k .. "HitAverage"] or 0) + (out.OffHand and out.OffHand[k .. "HitAverage"] or 0) > 0 then return true end
			end
		end
	end
	local elemental = deals("Fire", "Cold", "Lightning")
	-- the most frequent source whose Hits deal one of these kinds of damage
	local function dealing(X, cond, kinds, what)
		local seen = {}
		while true do
			local rate, from, d = X.source(function(o) return not seen[o] and (not cond or cond(o)) end, what)
			if not from then return 0 end
			if kinds(d.Env.player.output) then return rate, from, d end
			seen[from] = true
		end
	end

	ourTools, ourPace = tools, function(id, work) pace(id, work) return paces[id] end      -- (gemwords.lua works with the same)

	-- Apocalypse: "Requires 100 Glory", "Triggers one of three disasters every 0.75 seconds" for 12 seconds. Glory: the Power of an enemy Hit with
	-- Elemental damage, once each 0.5 seconds, and none while it lasts
	for _, id in ipairs({ "ApocalypseColdPlayer", "ApocalypseLightningPlayer", "ApocalypseFirePlayer" }) do
		pace(id, function(X)
			local a = X.with("ApocalypsePlayer")
			local hits, from = dealing(X, nil, elemental)
			if not a or not from then return 0 end
			local gains = ceil(X.stat("active_skill_requires_X_glory", a) / max(1, X.power * X.stat("active_skill_generates_mp_%_glory_per_elemental_hit", a) / 100))
			local lasts = X.lasts(a)
			local each = X.stat("unleash_the_elements_base_trigger_frequency_ms", a) / 1000 / (1 + X.stat("unleash_the_elements_trigger_frequency_+%", a) / 100)
			return floor(lasts / each + 1e-6) / 3 / (lasts + gains * max(0.5, 1 / hits)), a
		end)
	end
	-- Arctic Armour: "Gains a Stage every 0.73 seconds", a Melee Attack that hits you takes one
	pace("ArcticArmourPlayer", function(X) return min(X.asked("MeleeHitsTaken"), 1000 / X.stat("base_active_skill_buff_stack_gain_frequency_ms"), X.most()) end)
	-- Blessing of Lunaris: "your Cold Spells call down Moonbeams on Hit" while the Buff is up
	pace("BlessingOfLunarisBeamSpellPlayer", function(X)
		if not X.on("Lunaris") then return 0 end
		local rate, from = dealing(X, has(SkillType.Spell), deals("Cold"))
		return min(rate, X.most()), from
	end)
	-- Crackling and Gelid Palm: "no more than 5 times every 0.5 seconds"
	for _, id in ipairs({ "CracklingPalmPlayer", "GelidPalmPlayer" }) do
		pace(id, function(X) local rate, from = X.source(unarmed(X)) return min(rate, 5 / 0.5), from end)
	end
	-- Dart Traps: "Triggered when your Hazards are activated". A Trap is a Hazard
	pace("ReleaseDartsPlayer", function(X)
		local rate, from = 0, nil
		for _, o in ipairs(X.env.player.activeSkillList) do
			local flags = L.flags(X.env, o)
			if o ~= X.s and o.skillTypes[SkillType.Hazard] and not flags.disable and o.socketGroup and o.socketGroup.includeInFullDPS then
				local d = L.data(X.env, o)
				local r = d and (d.Speed or 0) or 0
				rate, from = rate + r, r > 0 and from or o
			end
		end
		return min(rate, X.most()), from
	end)
	pace("ChayulaCloneBodySwapPlayer", function(X) local n = X.asked("DreamersPath") return n > 0 and min(1 / n, X.most()) or 0 end)
	-- Transmutation Explosion: one kind of damage for each kind of Remnant, all with one cooldown
	pace("TriggeredExplosiveTransmutationExplosionPlayer", function(X)
		local all, kinds = 0, { "Physical", "Cold", "Fire", "Lightning", "Chaos" }
		for _, k in ipairs(kinds) do all = all + X.asked("Remnants" .. k) end
		return all > 0 and X.asked("Remnants" .. (kinds[X.part()] or "")) * min(1, X.most() / all) or 0
	end)
	-- Siege of Sands, Siege of Time: "for each stage reached, a Sand Mirage appears and uses the Sand Dash skill to slash through your target". The time to
	-- reach them all is less than the longest you can channel (9 Stages at 100% faster per Stage: 2.8 seconds, 11: 3.0, for 3.5)
	for clone, id in pairs({ CloneSiegeOfSandsDashPlayer = "SiegeOfSandsPlayer", CloneSiegeOfTimeDashPlayer = "SiegeOfTimePlayer" }) do
		pace(clone, function(X)
			local siege = X.with(id)
			local d = siege and L.data(X.env, siege)
			return d and (d.Speed or 0) * X.stat("sandstorm_waltz_max_stages", siege) or 0, siege
		end)
	end
	-- Fortifying Cry: "Can Trigger Shield Wave once per 5 enemy Power in range, counting up to 50 Power", by Shield Attacks
	pace("FortifyingCryShockwavePlayer", function(X)
		local cry = X.with("FortifyingCryPlayer")
		local hits, from = X.source(function(o) return o.skillTypes[SkillType.Attack] and o.skillTypes[SkillType.ShieldSkill] end)
		if not cry or not from then return 0 end
		return min(floor(min(X.power, 50) / 5) * X.most(cry), hits), from
	end)
	-- Volatile Ice: "Hits enemies every 0.5 seconds until affected Ignite expires"
	for _, id in ipairs({ "TriggeredFrostflamePlayer", "FrostflameNovaPlayer" }) do
		pace(id, function(X) return X.on("Frostflame") and 2 or 0 end)
	end
	pace("GalvanicFieldBuffPlayer", function(X)
		return X.on("GalvanicOrb") and 1000 / X.stat("base_galvanic_field_beam_delay_ms", nil, 2) or 0
	end)
	-- Harbinger of Madness: one from each Hit on a Rare or Unique enemy
	pace("HarbingerOfMadnessPlayer", function(X)
		if not X.env.enemyDB:Flag(nil, "Condition:RareOrUnique") then return 0 end
		return X.source()
	end)
	-- the Heralds: an enemy beside this one that you Shatter, or kill with Blood Loss on it, or while it is Shocked
	pace("HeraldOfIcePlayer", function(X) return X.asked("HeraldKills") end)
	pace("HeraldOfBloodPlayer", function(X)
		X.s.ourFlat = { "Physical", X.asked("BloodLossKilled") * X.stat("skill_herald_bleeding_enemies_explode_for_%_blood_loss_as_unscalable_physical_damage", nil, 2) / 100 }
		return X.asked("HeraldKills")
	end)
	pace("HeraldOfThunderPlayer", function(X)
		local rate, from = X.source(function(o) return o.skillTypes[SkillType.Attack] and not o.skillTypes[SkillType.Herald] end)
		return min(X.asked("HeraldKills") * X.stat("herald_of_thunder_storm_max_hits"), rate), from
	end)
	pace("HonourboundBladeShockwavePlayer", function(X)
		if not X.on("Honourbound") then return 0 end
		local rate, from = X.source(strike)
		return min(rate, X.most()), from
	end)
	-- Midnight Zenith: "+4 Arctic Petals on Critically Hitting Rare or Unique targets", "Consumes 10 to create 5 Ice Crystals"
	pace("MidnightStarPlayer", function(X)
		local share = min(X.asked("NightCrystals"), 100) / 100
		if share == 0 or not X.env.enemyDB:Flag(nil, "Condition:RareOrUnique") then return 0 end
		local crits, from = X.source(nil, "crit")
		local need = X.stat("midnight_star_attempt_to_consume_x_ice_seeds_to_create_an_ice_crystal_each_time_you_gain_ice_seeds")
		return share * crits * X.stat("midnight_star_gain_x_ice_seeds_when_you_critically_hit_a_rare_or_unique_enemy") / max(1, need) * X.stat("unique_nattblom_crystals_per_trigger"), from
	end)
	asked("TriggeredMoonbeamFromPowerChargePlayer", "PowerChargesSpent")
	-- Repulsion: a Hit on the Cursed enemy sets it off and removes the Curse. The next one takes a cast and its delay
	pace("CurseOfRepulsionShockwavePlayer", function(X)
		local curse = X.with("CurseOfRepulsionPlayer")
		local hits, from = X.source()
		local d = curse and from and L.data(X.env, curse)
		if not d or (d.Speed or 0) == 0 then return 0 end
		return min(1 / (1 / d.Speed + max(X.stat("curse_delay_duration_ms", curse), X.stat("repulsion_curse_when_detonated_prevent_curse_for_X_ms", curse)) / 1000), hits, X.most()), curse
	end)
	-- Temper Weapon: a strike of the anvil for each 3 of the 12 Empowered Attacks, then the Attacks
	pace("TemperWeaponCombustionPlayer", function(X)
		local t = X.with("TemperWeaponPlayer")
		local rate, from = X.source(function(o) return melee(o) and not o.skillTypes[SkillType.NeverExertable] end)
		if not t or not from then return 0 end
		local n, per = X.stat("imbue_weapon_max_exerts", t), max(1, X.stat("temper_weapon_empowers_per_strike", t))
		local d = L.data(X.env, t)
		local strikeTime = d and (d.Speed or 0) > 0 and 1 / d.Speed or t.activeEffect.grantedEffect.castTime
		return n / (n / per * strikeTime + X.stat("channel_skill_end_animation_duration_override_ms", t) / 1000 + n / rate), from
	end)
	-- Tempest Bell: each Bell rings when your other Attacks Hit it, "once every 0.3 seconds", and stands 6 seconds or 10 Hits
	pace("TempestBellPlayer", function(X)
		local bells = min(X.asked("Bells"), X.stat("base_number_of_tempest_bells_allowed"))
		local hits, from = X.source(function(o) return o.skillTypes[SkillType.Attack] end)
		if bells <= 0 or not from then return 0 end
		local lasts = min(X.lasts(), X.stat("bell_hit_limit") / hits)
		if X.part() == 3 then return bells * min(hits, 1000 / X.stat("bell_shockwave_cooldown_ms", nil, 3)), from end
		return min(bells / lasts, X.most()), from
	end)
	-- Toxic Pustules: 15 seconds, "1% faster per 11.65 damage target has taken from Poison"; how much it takes is asked (pustuleDamageTaken, % of the most)
	pace("TriggeredToxicPustuleOnPoisonPlayer", function(X)
		local rate, from = X.source()
		if not from then return 0 end
		local taken = min(X.env.modDB:Sum("BASE", nil, "Multiplier:PustuleGrowth"), 100) / 100 * X.stat("toxic_pustule_poison_damage_taken_for_max_damage_and_area_bonus")
		-- (steady damage p over the time t: t + p t t / 200x = 15, with p t = taken)
		local time = X.stat("base_skill_detonation_time") / 1000 / (1 + taken / (2 * 100 * X.stat("toxic_pustule_duration_expires_1%_faster_per_x_poison_millidamage_taken") / 1000))
		return min(1 / max(time, 0.05), rate, X.most()), from
	end)
	asked("TriggeredTrailOfCaltropsPlayer", "Caltrops")
	-- Valako's Charge: "Triggers after you take a total of 628 Lightning Hit Damage"
	pace("ValakosChargePlayer", function(X) return min(X.asked("LightningTaken") / max(1, X.stat("cast_on_damage_taken_threshold")), X.most()) end)
	asked("VividStampedePlayer", "StagWaves")

	-- the thrown weapons of the three schools: the explosion where the weapon lands, each time the cooldown is over
	for _, id in ipairs({ "BrinerotConduitPlayer", "RedbladeForgePlayer", "MutewindTempestPlayer" }) do pace(id, function(X) return X.most() end) end

	-- Elemental Storm: "based on the highest Elemental Damage type for the Hit that Triggered the storm" (its rate: the calculator's own rule)
	L.config.ElementalStormPlayer.rateMult = function(env, actor)
		local X = tools(env, actor)
		local rate, from, d = dealing(X, has(SkillType.Spell), elemental, "crit")
		local out, best, top = d and d.Env.player.output or {}, nil, 0
		for i, k in ipairs({ "Fire", "Lightning", "Cold" }) do
			if (out[k .. "HitAverage"] or 0) > top then best, top = i + 1, out[k .. "HitAverage"] end
		end
		return best == X.part() and 1 or 0, "the Element of the Hit that sets it off"
	end

	-- (without a skill that can set them off the calculator takes it that you cast these two yourself: they are Triggered only)
	for id, cond in pairs({ ElementalStormPlayer = has(SkillType.Spell), ElementalExpressionTriggeredPlayer = melee }) do
		L.config[id].triggerHandler = function(env, actor, config)
			if not select(2, dealing(tools(env, actor), cond, id == "ElementalStormPlayer" and elemental or function() return true end, "crit")) then actor.mainSkill.ourRate = 0 return end
			return L.default(env, actor, config)
		end
	end

	-- Arctic Tomb: "Gain a stage every 0.87 seconds", up to 10, and all go when you are Hit: Arctic Force deals its damage for each
	pace("TriggeredArcticTombPlayer", function(X)
		local tomb, hits = X.with("ArcticTombPlayer"), X.asked("HitsTaken")
		if not tomb or hits <= 0 then return 0 end
		local gain = 1000 / X.stat("arctic_tomb_stages_gained_every_x_ms", tomb)
		local rate = min(hits, gain, X.most())
		X.s.skillModList:NewMod("Multiplier:OurTombStages", "BASE", min(X.stat("arctic_tomb_maximum_number_of_stages", tomb), gain / rate), "Arctic Tomb")
		return rate
	end)
	-- Runic Tempering: your Thorns, once every 0.4 seconds
	-- (the Anvil itself deals nothing; its shockwave is the second part)
	pace("MoltenForgeAnvilPlayer", function(X) return min(X.asked("AnvilHits"), 1000 / X.stat("anvil_shockwave_cooldown_ms", nil, 2)) end)
	pace("RunicTemperingPlayer", function(X) return min(X.asked("HitsTaken"), 1000 / X.stat("runic_tempering_backlash_cooldown_ms")) end)
	-- what is stored up and then let go, each time it is full: stored each second, the most there is room for
	local function stored(X, each, most)
		X.s.skillData.PhysicalMin, X.s.skillData.PhysicalMax = most, most
		return most > 0 and min(each / most, 1 / (X.s.activeEffect.grantedEffect.castTime or 1)) or 0
	end
	pace("IronWardNovaPlayer", function(X)
		local w = X.with("IronWardPlayer")
		return w and stored(X, X.asked("PhysicalPrevented") * X.stat("warding_steel_gains_%_of_damage_from_mitigated_physical_damage", w) / 100, X.stat("warding_steel_maximum_stored_mitigated_physical_damage", w))
	end)
	pace("SerpentBearerNovaPlayer", function(X)
		local w = X.with("SerpentBearerPlayer")
		return w and stored(X, min(X.asked("SprintShare"), 100) / 100 * X.stat("serpent_bearer_gains_venom_per_minute", w) / 60, X.stat("serpent_bearer_maximum_stored_poison_damage", w))
	end)
	-- Blood Reservoir: full, it deals what it stored each second for 4 seconds, "up to 100% more Duration" by how full it is. Nothing scales it
	pace("LeechBearerActivePlayer", function(X)
		local w = X.with("LeechBearerPlayer")
		local most = w and X.stat("leech_bearer_maximum_stored_physical_damage", w) or 0
		X.out.PhysicalDot = min(X.asked("BloodStored") * X.lasts() * (1 + X.stat("leech_bearer_duration_+%_final_per_incubation_+%")), most)
		return 0
	end)
	-- Briarpatch: "Stores 1% of Physical Attack damage dealt", a Spell makes the patch, one each 8 seconds. Thorny Ground deals its damage when it is
	-- made, then to those who move on it, twice a second at most
	pace("BriarpatchPlayer", function(X)
		local cast, from = X.source(has(SkillType.Spell), "use")
		local hits, attack, d = dealing(X, has(SkillType.Attack), deals("Physical"))
		if not from or not attack then return 0 end
		local all, physical = 0, 0
		for _, hand in ipairs({ d.Env.player.output, d.Env.player.output.MainHand or { }, d.Env.player.output.OffHand or { } }) do
			for _, k in ipairs({ "Physical", "Lightning", "Cold", "Fire", "Chaos" }) do
				local n = hand[k .. "HitAverage"] or 0
				all, physical = all + n, physical + (k == "Physical" and n or 0)
			end
		end
		local wait = max(X.stat("briarpatch_ground_creation_delay_ms") / 1000, 1 / cast)
		local store = min(X.stat("briarpatch_maximum_stored_physical_damage"), (d.Env.player.output.TotalDPS or 0) * physical / max(all, 1) * wait * X.stat("briarpatch_stores_permyriad_of_physical_damage_dealt") / 10000)
		X.s.skillData.PhysicalMin, X.s.skillData.PhysicalMax = store, store
		return (1 + (X.on("ThornyMoves") and 2 * min(X.lasts(), wait) or 0)) / wait, from
	end)
	-- Herald of Chayula: each Attack Hit inflicts Decay, and Dreamer's Wrath turns all there is into the explosion's damage. Decay lasts 8 seconds
	pace("HeraldOfChayulaPlayer", function(X)
		local uses = X.asked("DreamersWrath")
		local hits, from = X.source(function(o) return o.skillTypes[SkillType.Attack] and not o.skillTypes[SkillType.Herald] end)
		if uses <= 0 or not from then return 0 end
		local decay = X.stat("skill_grants_apply_X_decay_on_hit_with_non_herald_attacks") * calcLib.mod(X.s.skillModList, X.s.skillCfg, "DecayInflicted") * hits * min(8, 1 / uses) * X.stat("skill_deal_X_chaos_damage_per_decay_consumed", nil, 2)
		X.s.skillData.ChaosMin, X.s.skillData.ChaosMax = decay, decay
		return uses, from
	end)
	pace("UniqueAtziriHeraldPlayer", function(X)
		X.s.ourFlat = { "Physical", X.asked("BloodLossKilled") * X.stat("skill_herald_bleeding_enemies_explode_for_%_blood_loss_as_unscalable_physical_damage", nil, 2) / 100 }
		return X.asked("HeraldKills")
	end)

	-- Minions: s.ourCount of them, or s.ourUses: how often all of them together use their skill each second (Modules/Calcs.lua)
	local function minions(id, what, work) pace(id, function(X) X.s[what] = work(X) or 0 return 0 end) end
	-- "Summons 4 Werewolves", and each that dies explodes
	minions("WerewolfPackPlayer", "ourCount", function(X) return X.stat("skill_werewolf_pack_size") end)
	-- Beetle Swarm: a Beetle every 2 seconds, and 2 for each Corpse, no more than one Corpse each 1.2 seconds. Each explodes once
	minions("BeetleSwarmPlayer", "ourUses", function(X)
		local faster = calcLib.mod(X.s.skillModList, X.s.skillCfg, "CooldownRecovery")
		return faster * 1000 / X.stat("base_secondary_cooldown_modifiable_repeat_interval_ms") + 2 * min(X.asked("BeetleCorpses"), faster * 1000 / X.stat("base_cooldown_modifiable_repeat_interval_ms"))
	end)
	-- Verisium Manifestations: one for each Attack Hit, as far as the cooldown, the Runic Ward you regain and the limit let them be
	minions("TriggeredManifestRunePlayer", "ourCount", function(X)
		local most, own = X.stat("base_number_of_verisium_runes_allowed"), X.asked("Manifestations")
		if own > 0 then return min(own, most) end
		local hits, from = X.source(function(o) return o.skillTypes[SkillType.Attack] end)
		local ward = X.s.activeEffect.grantedEffect.levels[1].cost
		return from and min(most, X.lasts() * min(hits, X.most(), (X.out.WardRegenRecovery or 0) / (ward and ward.Ward or 30)))
	end)
	-- Foul Eyes: "20% chance when you or your Minions Hit a Rare or Unique enemy under the Watcher's Gaze", for 10 seconds, 12 at most
	minions("LightlessStalkerEyeSummonPlayer", "ourCount", function(X)
		local stalker, own = X.with("LightlessStalkerPlayer"), X.asked("FoulEyes")
		local most = X.stat("base_maximum_phantasmal_eye_allowed")
		if own > 0 then return min(own, most) end
		if not stalker or not X.env.enemyDB:Flag(nil, "Condition:RareOrUnique") then return 0 end
		return min(most, X.lasts() * X.source() * X.stat("phantasmal_eye_spawn_chance_on_hit_%_against_rare_unique", stalker) / 100)
	end)
	minions("RaiseHuskPlayer", "ourCount", function(X) return min(X.asked("Husks"), X.stat("base_number_of_husks_allowed")) end)
	minions("CovenantOfGhorrPlayer", "ourCount", function(X) return X.asked("Bloatflies") end)
	-- what the page says is counted as 0 while such a skill or Minion has nothing to go by (headless.lua silentSkills)
	ourNeeds = { TriggeredArcticTombPlayer = 1, RunicTemperingPlayer = 1, IronWardNovaPlayer = 1, SerpentBearerNovaPlayer = 1, LeechBearerActivePlayer = 2, BriarpatchPlayer = 1, HeraldOfChayulaPlayer = 1, UniqueAtziriHeraldPlayer = 1,
		CorpsewadeCorpseCloudPlayer = 2, TriggeredBloodMoonCrystalPlayer = 1, OurShrineFire = 1, OurShrineCold = 1, OurShrineLightning = 1, SummonDominatedSpectrePlayer = 1, TriggeredSkitteringStoneOnSlamPlayer = 1,
		TriggeredManifestRunePlayer = 1, LightlessStalkerEyeSummonPlayer = 1, RaiseHuskPlayer = 1, CovenantOfGhorrPlayer = 1 }
	-- a second skill of such a Minion: which one, and how often each second all together
	-- (cap: no more often than its cooldown lets it)
	ourMinionAlso = { WerewolfPackPlayer = { 2, function(env) return env.modDB:Sum("BASE", nil, "Multiplier:OurMinionDeaths") end },
		-- Ruzhan's Zealotry: "When you use a damaging Skill, Ruzhan emerges to Strike enemies near your target"
		SummonFireDjinnPlayer = { 5, function(env)
			return (tools(env, env.player).source(function(o) return o.skillTypes[SkillType.Hit] or o.skillTypes[SkillType.DamageOverTime] end, "use"))
		end, cap = true } }

	-- ... or one a support gives it. Minion Instability: "explode when reduced to Low Life, dealing 15% of their maximum Life"
	ourMinionBursts = { MinionInstability = function(env) return env.modDB:Sum("BASE", nil, "Multiplier:OurLowLifeBursts") end }

	-- What lines of items trigger (the lines themselves: "rules" below)
	local weapon = function(o) return o.skillTypes[SkillType.Attack] and not o.skillTypes[SkillType.NonWeaponAttack] end
	local shots = function(o) return weapon(o) and o.skillTypes[SkillType.Projectile] and not o.skillTypes[SkillType.Melee] end
	local function enemy(X, name) return X.env.enemyDB:Flag(nil, "Condition:" .. name) end
	-- Molten Shower: "Hits with this Weapon have 5% chance to Trigger Molten Shower per 25 Strength"
	pace("TriggeredMoltenShowerPlayer", function(X)
		local hits, from = X.source(weapon)
		return min(hits * min(X.env.modDB:Sum("BASE", nil, "OurMoltenShower"), 100) / 100, X.most()), from
	end)
	-- each time the enemy is Heavy Stunned. Anchor Drop only on a Rare or Unique one
	for _, id in ipairs({ "AnchorDropPlayer", "SmashToSmithereensPlayer", "TriggeredImpalingBladeOnStunPlayer" }) do
		pace(id, function(X) return (id ~= "AnchorDropPlayer" or enemy(X, "RareOrUnique")) and min(X.asked("HeavyStuns"), X.most()) or 0 end)
	end
	-- (the disk stays where it is and hits every 0.15 seconds)
	pace("SandDiskPlayer", function(X) return X.asked("HeavyStuns") * floor(X.lasts() * 1000 / X.stat("sand_disk_hit_frequency_ms") + 1e-6) end)
	-- Geyser: "Pulses every 0.15 seconds" for 6 seconds, one for each Flask, 15 at most
	pace("GeyserPlayer", function(X) return min(X.asked("FlasksUsed") * X.lasts(), X.stat("geyser_base_limit")) * 1000 / X.stat("solar_orb_base_pulse_frequency_ms") end)
	-- Blood Nova; its Blood Ground stays 8 seconds
	pace("TriggeredBloodNovaFromLifeFlaskPlayer", function(X)
		local rate = min(X.asked("LifeFlasksUsed"), X.most())
		if X.part() == 2 then X.s.skillModList:NewMod("Damage", "MORE", (min(1, rate * X.lasts()) - 1) * 100, "Blood Ground") end
		return rate
	end)
	-- Eternal Screams: "every 0.5 seconds until the affected Pin expires"
	pace("EternalScreamsPlayer", function(X) return enemy(X, "Pinned") and 1000 / X.stat("active_skill_damage_tick_interval_ms") or 0 end)
	-- Mountain's Wake: one each 0.2 seconds while you move, for as many Crushing Pressure as you gained standing still, one each 0.25 seconds
	pace("TriggeredMountainsWakePlayer", function(X) local m = min(X.asked("MoveShare"), 100) / 100 return min(m / 0.2, (1 - m) / 0.25) end)
	-- Thunderous Impact: your own Skills that leap
	pace("TriggeredThunderousImpactPlayer", function(X) local rate, from = X.source(has(SkillType.Jumping), "use") return rate, from end)
	-- Bloodmoon Crystals: 9% of what the Bleeding on the enemy has still to deal, from a Hit on a Frozen one. The Bleeding is on average half as old as
	-- the Hits that inflict one come apart
	pace("TriggeredBloodMoonCrystalPlayer", function(X)
		if not enemy(X, "Frozen") then return 0 end
		local hits, from, best, bleed, seen = 0, nil, 0, nil, {}
		while true do
			local rate, o, d = X.source(function(o) return not seen[o] end)
			if not o then break end
			seen[o] = true
			if not from then hits, from = rate, o end
			local out = d.Env.player.output
			local n = (out.BleedDPS or 0) * (out.BleedDuration or 0)
			if n > best then best, bleed = n, { rate = rate * (out.BleedChance or 0) / 100, lasts = out.BleedDuration } end
		end
		if not bleed or bleed.rate <= 0 then return 0 end
		local apart = 1 / bleed.rate
		X.s.ourFlat = { "Physical", best * (1 - min(apart, bleed.lasts) / 2 / bleed.lasts) * X.stat("triggered_blood_moon_crystals_physical_damage_equal_to_x_permilliage_of_remaining_bleed_damage") / 1000 }
		return min(hits, X.most()) * min(1, bleed.lasts / apart), from
	end)
	-- Surges: a Projectile takes one of each kind along, and it goes off where the flight ends. No more than you gain, no more than you shoot
	local function surges(X, gained)
		local rate, from = X.source(shots, "use")
		return min(gained, rate), from
	end
	-- "When you Reload, triggers Gemini Surge to alternately gain 6 Cold Surges or 6 Fire Surges": half of the reloads for each kind
	pace("GeminiSurgePlayer", function(X)
		local rate, from, d = X.source(shots, "use")
		local bolts = d and d.Env.player.output.EffectiveBoltCount
		if not bolts or bolts <= 0 or bolts == huge then return 0 end
		return min(rate, rate / bolts * X.env.modDB:Sum("BASE", nil, "OurGeminiSurges")) / 2, from
	end)
	pace("ChaosSpearTriggerChaosSurgePlayer", function(X) return surges(X, X.asked("ChargesSpent") * X.env.modDB:Sum("BASE", nil, "OurSurgesChaos")) end)
	pace("AmazonTriggerElementalSurgePlayer", function(X) return surges(X, X.asked("ChargesSpent") * X.env.modDB:Sum("BASE", nil, "OurSurges" .. ({ "Cold", "Fire", "Lightning" })[X.part()])) end)
	-- the Guided Shrines: as a monster's Spell of your level; the meteors come every 2.5 seconds
	for k, x in pairs({ Fire = { 20, 1 / 2.5, 1 }, Cold = { 0.6, 1, 1.05 }, Lightning = { 10, 1, 1.06 } }) do      -- (the third: Critical Hits, 5% and 6% of them)
		pace("OurShrine" .. k, function(X)
			local level = X.env.build.characterLevel
			X.s.ourFlat = { k, data.gameConstants.SkillDamageBaseEffectiveness * x[1] * x[3] * (1 + 0.1 * (level - 1)) * 1.04 ^ (level - 1) }
			return X.asked("ShrineHits") * x[2]
		end)
	end
	-- the lines of Bloodmarked items
	asked("TriggeredFleshChunksOnKillPlayer", "KillsBeside")
	asked("TriggeredBoneShrapnelOnPinPlayer", "Pins")
	asked("TriggeredAcceleratedGrowthOnDrenchPlayer", "Drenches")
	-- ("Only deals Damage of Elements matching Consumed Ailments": an Ignite, so Fire)
	pace("TriggeredElementalDischargeOnConsumeIgnitePlayer", function(X)
		for _, k in ipairs({ "Cold", "Lightning" }) do X.s.skillModList:NewMod("DealNo" .. k, "FLAG", true, "Elemental Discharge") end
		return min(X.asked("IgnitesConsumed"), X.most())
	end)
	asked("BlazingGlarePlayer", "HitsTaken")
	pace("TriggeredIceFragmentsOnHitPlayer", function(X)
		if not enemy(X, "Frozen") then return 0 end
		local hits, from = X.source()
		return min(hits, X.most()), from
	end)
	pace("TriggeredBuriedBladeFromFrenzyChargePlayer", function(X) local hits, from = X.source() return min(hits, X.asked("FrenzySpent")), from end)
	pace("TriggeredCraterFromEnduranceChargePlayer", function(X) local slams, from = X.source(has(SkillType.Slam), "use") return min(slams, X.asked("EnduranceSpent")), from end)
	pace("EngulfedInDarknessFromHitWithChaosSkillsPlayer", function(X)
		local hits, from = X.source(has(SkillType.Chaos))
		return min(hits, X.asked("EngulfedBursts")), from
	end)
	minions("TriggeredSkitteringStoneOnSlamPlayer", "ourCount", function(X)
		return min(X.stat("maximum_hatching_elementals_allowed"), min((X.source(has(SkillType.Slam), "use")), X.most()) * X.lasts())
	end)
	-- Blood Pool: there for 4 seconds after each Sand Disk
	pace("TriggeredSandDiskBloodGroundPlayer", function(X)
		local disks, from = X.source(function(o)
			for _, set in ipairs(o.activeEffect.grantedEffect.statSets or {}) do
				for _, st in ipairs(set.stats or {}) do if st == "is_sand_disk_stat_set" then return true end end
			end
		end, "use")
		for _, o in ipairs(X.env.player.activeSkillList) do      -- (Sand of the Dunes leaves one too)
			if o.activeEffect.grantedEffect.id == "SandDiskPlayer" and not L.flags(X.env, o).disable then disks = disks + X.asked("HeavyStuns") end
		end
		X.s.skillModList:NewMod("Damage", "MORE", (min(1, disks * X.lasts()) - 1) * 100, "Blood Pool")
		return 0, from
	end)
	asked("UniqueEarthboundTriggeredSparkPlayer", "ShockedKills")
	pace("CorpsewadeCorpseCloudPlayer", function(X)
		if X.part() == 2 then return X.asked("GasBlasts") end
		if not X.on("InGas") then X.s.skillModList:NewMod("Damage", "MORE", -100, "Corpsewade") end
		return 0
	end)
	-- Dark Pact: without a Minion it takes your own Life, "with 100% more damage"
	pace("DarkPactPlayer", function(X)
		local life = X.asked("PactLife")
		if life <= 0 then
			life = X.out.Life or 0
			X.s.skillModList:NewMod("Damage", "MORE", 100, "Dark Pact")
		end
		for _, k in ipairs({ "ChaosMin", "ChaosMax" }) do X.s.skillModList:NewMod(k, "BASE", life * X.stat("skeletal_chains_aoe_%_health_dealt_as_chaos_damage") / 100, "Dark Pact") end
		return false
	end)
	-- Untether: "Explodes after enemy is dealt damage equal to 100% of its Ailment Threshold", within 6 seconds, by the strongest of your other
	-- skills. 5 seeds at most
	pace("AbyssalLivingBomb", function(X)
		local deals = 0
		for _, o in ipairs(X.env.player.activeSkillList) do
			if o ~= X.s and o.socketGroup and o.socketGroup.includeInFullDPS and not o.minion and not L.flags(X.env, o).disable and not paces[o.activeEffect.grantedEffect.id] then
				local d = L.data(X.env, o)
				deals = max(deals, d and d.Env.player.output.TotalDPS or 0)
			end
		end
		local after = deals > 0 and data.monsterAilmentThresholdTable[X.env.enemyLevel] * calcLib.mod(X.env.enemyDB, nil, "EnemyAilmentThreshold") / deals or huge
		if after > X.lasts() then return 0 end
		return min(calcLib.mod(X.s.skillModList, X.s.skillCfg, "Speed") / X.s.activeEffect.grantedEffect.castTime, 5 / after)
	end)

	-- Second parts of a skill that Full DPS adds to its first (Modules/Calcs.lua has the older ones). "asked": only while that setting is on
	ourAlso = {
		ApocalypseLightningPlayer = { { 2 } }, CracklingPalmPlayer = { { 2 } }, GelidPalmPlayer = { { 2 } },
		CorpseCloudPlayer = { { 2, "asked", "OurGasExploded" } }, CorpsewadeCorpseCloudPlayer = { { 2 } }, PoisonTrapPlayer = { { 2, "asked", "OurGasExploded" } },
		ReleaseToxinsPlayer = { { 2, "asked", "OurGasExploded" } },
		ElementalExpressionTriggeredPlayer = { { 2 }, { 3 }, { 4 } }, ElementalStormPlayer = { { 2 }, { 3 }, { 4 } },
		ElementalSunderingPlayer = { { 2, "asked", "OurSunderFreeze" }, { 3, "asked", "OurSunderIgnite" }, { 4, "asked", "OurSunderShock" } },
		TriggeredExplosiveTransmutationExplosionPlayer = { { 2 }, { 3 }, { 4 }, { 5 } },
		HeraldOfChayulaPlayer = { { 2 } }, UniqueAtziriHeraldPlayer = { { 2 } },
		GeminiSurgePlayer = { { 2 } }, AmazonTriggerElementalSurgePlayer = { { 2 }, { 3 } }, TriggeredBloodNovaFromLifeFlaskPlayer = { { 2 } },
		FrostflameNovaPlayer = { { 2 } }, GalvanicFieldBuffPlayer = { { 2 } }, HeraldOfIcePlayer = { { 2 } }, HeraldOfBloodPlayer = { { 2 } }, HeraldOfThunderPlayer = { { 2 } },
		TriggeredBloodNovaPlayer = { { 2, "dot" } }, MidnightStarPlayer = { { 2 } }, TempestBellPlayer = { { 2 }, { 3 } }, ValakosChargePlayer = { { 2 } }, 
		VolatileDeadPlayer = { { 2 }, { 3 } }, BitterDeadPlayer = { { 2 }, { 4, "asked", "OurCorpsesThere" } },
		BrinerotConduitPlayer = { { 2 } }, RedbladeForgePlayer = { { 2 } }, MutewindTempestPlayer = { { 2 } },
		-- each use does both (27 Dec 2026)
		CoilingBoltsPlayer = { { 2 } }, SiegeCascadePlayer = { { 2 } }, SiegeBallistaProjectilePlayer = { { 2 } }, SpearOfSolarisPlayer = { { 2 }, { 3 } }, WindSerpentsFuryPlayer = { { 2 } }, GravenStakesPlayer = { { 2 } },
		PerfectSquallPlayer = { { 2, "instead" } }, PerfectDrawPlayer = { { 2, "instead" } }, GatheringStormPlayer = { { 2, "instead" } },      -- (released with Perfect Timing, as Snipe is)
		-- the last strikes of a sequence ("ourHitsOf" below gives each its share)
		IceStrikePlayer = { { 2 } }, TempestFlurryPlayer = { { 3 } }, PrimalStrikesPlayer = { { 3 } }, HaemorrhagePlayer = { { 2 } }, WolfShredPlayer = { { 2 }, { 3 } },
		MoltenForgeAnvilPlayer = { { 2 } },
	}
	-- more parts of skills whose first ones Modules/Calcs.lua has
	local further = { GasArrowPlayer = { { 3, "asked", "OurGasExploded" } }, ToxicGrenadePlayer = { { 3, "asked", "OurGasExploded" } }, AcidicConcoctionPlayer = { { 3, "asked", "OurGasExploded" } }, PestilentVolleyPlayer = { { 3, "asked", "OurGasExploded" } } }
	local shares = { }
	for _, row in ipairs(askedParts) do
		for _, x in ipairs(row[4]) do
			if x[2] then
				local gore = row[2] == "OurEachParried" and (x[2] == "ChannelledBloodiedBladePlayer" or x[2] == "GladiatorsProwessPlayer")
				further[x[2]] = further[x[2]] or { }
				table.insert(further[x[2]], { x[3], "asked", gore and "OurGore" or row[2] })
				if row[1] == "count" or row[1] == "each" then
					shares[x[2]] = shares[x[2]] or { }
					shares[x[2]][x[3]] = { row[2]:sub(4), row[1], x[4] or huge, x[5] and x[5]:sub(4) }
				end
			end
		end
	end
	function ourAlsoToo(id, also)
		if not further[id] then return also end
		local all = { }
		for _, list in ipairs({ also or { }, further[id] }) do for _, part in ipairs(list) do all[#all + 1] = part end end
		return all
	end
	-- How many times one use hits the enemy. part: which part, ask: what the player said ("Multiplier:Our...")
	local function corpses(stat) return function(part, ask, skill)
		local e = skill.activeEffect
		return part > 1 and min(ask("CorpsesUsed"), calcLib.buildSkillInstanceStats(e, e.grantedEffect, e.grantedEffect.statSets[1])[stat] or 1) or 1
	end end
	local function pieces(ask, most) return function(_, n) return max(1, min(n(ask), most)) end end
	ourHitsOf = {
		TriggeredMoltenShowerPlayer = pieces("MoltenPieces", 4), TriggeredBloodMoonCrystalPlayer = pieces("CrystalPieces", 4),
		ApocalypseColdPlayer = function(part, ask) return max(1, min(ask("HailChunks"), 9)) end,
		ApocalypseLightningPlayer = function(part) return part == 1 and 3 or 1 end,
		VolatileDeadPlayer = corpses("volatile_dead_base_number_of_corpses_to_consume"),
		BitterDeadPlayer = corpses("volatile_dead_base_number_of_corpses_to_consume"),
		-- "Hand of Chayula Echoes an additional time for each Curse on you", and an Echo deals 50% less damage
		HandOfChayulaPlayer = function(_, _, skill) return 1 + skill.skillModList:Sum("BASE", nil, "OurChayulaEchoes") / 100 end,
		-- Requiem: 12 seconds of it for 100 anguish at 3.33 a second, which is 30 seconds
		CrossbowRequiemPlayer = function() return 12 / (12 + 100 / 3.33) end,
		VipersBitePlayer = function(part) return part == 2 and 2 or 1 end,      -- (the serpent, when it emerges and when its jaws shut)
		-- "For each Frenzy Charge consumed, a Wind Serpent follows", and it needs one
		WindSerpentsFuryPlayer = function(part, _, skill) return part == 2 and max(1, skill.skillModList:GetMultiplier("RemovableFrenzyCharge", skill.skillCfg)) or 1 end,
		-- the stake lodges in what it does not Pierce: a Rare or Unique enemy
		GravenStakesPlayer = function(part, _, skill) return (part == 1 or not ourAlsoRun or skill.actor.enemy.modDB:Flag(nil, "Condition:RareOrUnique")) and 1 or 0 end,
		-- "Consuming Freeze enhances the explosion": one or the other
		SnipePlayer = function(part, _, skill) return part == 2 and ourAlsoRun and skill.skillModList:Flag(nil, "Condition:OurEachFrozen") and 0 or 1 end,
		-- "Consume the elemental energy from a Frozen, Shocked or Ignited enemy", or cast on a Frostbolt. It never inflicts one of them itself
		SnapPlayer = function(_, ask, skill) local speed = skill.actor.output.Speed or 0 return speed > 0 and min(ask("Snaps") / speed, 1) or 0 end,
	}
	-- how much of the time a thing that hits at an interval of its own is there
	local function there(_, _, skill) local out = skill.actor.output return min(1, (out.Speed or 0) * (out.Duration or 0)) end
	ourHitsOf.WorldcutterPlayer = function(part, ...) return part == 3 and there(part, ...) or 1 end
	for id, parts in pairs(shares) do
		local was = ourHitsOf[id]
		ourHitsOf[id] = function(part, ask, skill, ...)
			local x = parts[part]
			if not x or not ourAlsoRun then return was and was(part, ask, skill, ...) or 1 end
			local most = x[3]
			if type(most) == "string" then
				local e, name = skill.activeEffect, most
				most = 1
				for _, i in ipairs({ 1, part }) do most = max(most, calcLib.buildSkillInstanceStats(e, e.grantedEffect, e.grantedEffect.statSets[i], skill.actor.modDB:Flag(nil, "GemlingQuality"))[name] or 0) end
			end
			if id == "EntanglePlayer" and skill.skillModList:Flag(nil, "Condition:OurOvergrown") then most = most * 2 end
			local n = min(ask(x[1]), most) * (x[4] and ask(x[4]) or 1)
			local speed = skill.actor.output.Speed or 0
			return (x[2] == "each" or x[4]) and (speed > 0 and n / speed or 0) or n
		end
	end
	-- Attacks that are a sequence: { how many times slower or faster each part is, how often it comes, how many Hits it is }. A part's share is
	-- what it is of the time the whole sequence takes, so all parts together are what the sequence deals. A part picked on the page stays whole
	-- too: { part = how many of it one sequence brings } beside the strikes themselves
	local function sequence(id, list, too)
		local whole = 0
		for _, x in ipairs(list) do whole = whole + x[2] / x[1] end
		ourHitsOf[id] = function(part, _, skill)
			if part > 1 and not ourAlsoRun then return 1 end
			-- (Haemorrhage: the Final Strike is "performed immediately if you use this Skill from Ready Stance")
			if id == "HaemorrhagePlayer" and skill.skillModList:Flag(nil, "Condition:OurFromReady") then return part == 1 and 0 or part == 2 and 1 or 0.75 end
			local n = too and too[part] or 0
			for _, x in ipairs(list) do
				if x.part == part then n = n + x[2] * (x[3] or 1) / (x.at or x[1]) end
			end
			return n / whole
		end
	end
	sequence("IceStrikePlayer", { { 1, 2, part = 1 }, { 0.5, 1, part = 2 } })
	sequence("TempestFlurryPlayer", { { 1, 2, part = 1 }, { 0.65, 1, 3, part = 1, at = 1 }, { 0.55, 1, part = 3 } })
	sequence("PrimalStrikesPlayer", { { 1, 2, part = 1 }, { 0.65, 1, part = 3 } }, { [2] = 2 })      -- (a spirit for each of the first two; how many the third calls is not said)
	sequence("HaemorrhagePlayer", { { 1, 2, part = 1 }, { 0.75, 1, part = 2 } }, { [3] = 3 })
	sequence("WolfShredPlayer", { { 1, 2, part = 1 }, { 1.35, 3, part = 2 }, { 0.45, 1, 2, part = 3 } })
	-- Suspend in Time: each Spell you cast leaves a Mimic that casts it once more with half the damage, all together when there are 4. The first is gone
	-- after 5 seconds, so 4 have to come within them
	function ourSandMimics(skill, out)
		local t = skill.skillTypes
		if not skill.skillModList:Flag(nil, "OurSandMimics") or not t[SkillType.Spell] or t[SkillType.Triggered] or t[SkillType.Channel] or t[SkillType.Instant] or skill.minion then return 1 end
		return (out.Speed or 0) * 5 > 3 and 1.5 or 1
	end
	return paces
end

if mode == "rules" then
	local mod, flag, ours, none = L.mod, L.flag, L.ours, L.none
	local function skill(line, id) ours(line, { mod("ExtraSkill", "LIST", { skillId = id, level = 20 }) }) end
	local function counted(line) ours(line, { flag("OurTriggers") }) end      -- (its skill comes with the item's own line, and "pace" above says how often)
	-- more fissures: how many of them hit the enemy is asked (OurFissuresHit)
	local fissures = { type = "SkillType", skillType = SkillType.CreatesFissure }
	for _, p in ipairs({ "^(%d+)%% surpassing chance to create an additional fissure$", "^(%d+)%% surpassing chance for fissures to branch an additional time$", "^skills which create fissures have an? (%d+)%% chance to create an additional fissure$" }) do
		ours(p, function(num) return { mod("OurExtraFissures", "BASE", num / 100, fissures) } end)
	end
	ours("^fissures branch an additional time$", { mod("OurExtraFissures", "BASE", 1, fissures) })
	ours("^hits with this weapon have ([%d%.]+)%% chance to trigger molten shower per ([%d%.]+) strength$", function(num, _, per) return { mod("OurMoltenShower", "BASE", num, { type = "PerStat", stat = "Str", div = tonumber(per) }) } end)
	ours("^when you reload, triggers gemini surge to alternately%s+gain ([%d%.]+) cold surges or [%d%.]+ fire surges$", function(num) return { mod("OurGeminiSurges", "BASE", num) } end)
	ours("^when you consume a charge,? trigger chaotic surge to gain ([%d%.]+) chaos surges?$", function(num) return { mod("OurSurgesChaos", "BASE", num) } end)
	ours("^when you consume a charge, trigger elemental surge to gain ([%d%.]+) (%a+) surges?$", function(num, _, k) return { mod("OurSurges" .. k:gsub("^%l", string.upper), "BASE", num) } end)
	ours("^trigger suspend in time on casting a spell$", { flag("OurSandMimics") })
	for _, line in ipairs({ "^trigger anchor drop skill when you heavy stun rare and unique enemies$", "^trigger geyser skill when you use a flask$", "^trigger eternal screams when you pin an? %a+$",
		"^gain %d+ crushing pressure every [%d%.]+ seconds while stationary, up to a maximum of %d+$", "^consume %d+ crushing pressure to trigger mountain's wake every [%d%.]+ seconds while moving$",
		"^skills which leap into the air trigger thunderous impact when you land$", "^trigger raise husk if a minion is killed this way$", "^trigger blood ?moon crystals on hitting a bleeding and frozen %a+$",
		-- (Curtain Call deals no damage: it blinds, which is a setting, and hides you)
		"^trigger curtain call when your marks activate$" }) do counted(line) end
	for k, id in pairs({ meteoric = "OurShrineFire", tempest = "OurShrineLightning", freezing = "OurShrineCold" }) do
		ours("^grants effect of guided " .. k .. " shrine$", { mod("ExtraSkill", "LIST", { skillId = id, level = 1, noSupports = true }) })
	end
	-- "Slain enemies explode, dealing Chaos damage equal to a quarter of their maximum Life"
	ours("^grants effect of dreaming gloom shrine$", function() return (modLib.parseMod("Enemies you Kill have a 100% chance to explode, dealing a quarter of their maximum Life as Chaos Damage")) end)
	skill("^trigger blood nova when you use a life flask$", "TriggeredBloodNovaFromLifeFlaskPlayer")
	skill("^trigger toxic pustule when you poison an? %a+$", "TriggeredToxicPustuleOnPoisonPlayer")
	skill("^trigger flesh chunks on kill$", "TriggeredFleshChunksOnKillPlayer")
	skill("^trigger impaling blade when you heavy stun an? %a+$", "TriggeredImpalingBladeOnStunPlayer")
	skill("^trigger ice fragments when you hit a frozen %a+$", "TriggeredIceFragmentsOnHitPlayer")
	skill("^trigger elemental discharge when you consume ignite$", "TriggeredElementalDischargeOnConsumeIgnitePlayer")
	skill("^trigger bone shrapnel when pinning an? %a+$", "TriggeredBoneShrapnelOnPinPlayer")
	skill("^trigger accelerated growth when you drench an? %a+$", "TriggeredAcceleratedGrowthOnDrenchPlayer")
	skill("^spend a power charge if able when you hit an? %a+ to trigger moonbeams$", "TriggeredMoonbeamFromPowerChargePlayer")
	skill("^spend an endurance charge if able when you slam to trigger crater$", "TriggeredCraterFromEnduranceChargePlayer")
	skill("^spend a frenzy charge if able when hitting an? %a+ to trigger buried blade$", "TriggeredBuriedBladeFromFrenzyChargePlayer")
	skill("^trigger skittering stone on slam$", "TriggeredSkitteringStoneOnSlamPlayer")
	skill("^trigger engulf in darkness on hit with chaos skills$", "EngulfedInDarknessFromHitWithChaosSkillsPlayer")
	skill("^trigger blood pool when your sand disks expire$", "TriggeredSandDiskBloodGroundPlayer")
	ours("^hand of chayula echoes an additional time for each curse on you$", { mod("OurChayulaEchoes", "BASE", 50, { type = "Multiplier", var = "CurseOnSelf" }) })
	ours("^grants skill: level (%d+) untether$", function(num) return { mod("ExtraSkill", "LIST", { skillId = "AbyssalLivingBomb", level = num }) } end)
	ours("^grants skill: level (%d+) dark pact$", function(num) return { mod("ExtraSkill", "LIST", { skillId = "DarkPactPlayer", level = num }) } end)
	-- (it catches a Rare Undead for later use and deals no damage: "base_deal_no_damage"; and every spear has Spear Throw by itself)
	counted("^grants skill: level %d+ his grave command$")
	counted("^grants skill: spear throw$")
	-- Corpsewade leaves a gas cloud every 1.2 metres, Earthbound's Spark comes from killing a Shocked enemy
	ours("^trigger decompose every [%d%.]+ metres travelled$", { mod("ExtraSkillVariant", "LIST", { skillId = "CorpseCloudPlayer", variantId = "CorpsewadeCorpseCloudPlayer" }),
		flag("OurCorpsewade", { type = "Condition", var = "OurInGas" }), mod("OurCorpsewade", "BASE", 1, { type = "Multiplier", var = "OurGasBlasts" }) })
	ours("^trigger spark skill on killing a shocked %a+$", { mod("ExtraSkillVariant", "LIST", { skillId = "SparkPlayer", variantId = "UniqueEarthboundTriggeredSparkPlayer" }), mod("OurEarthbound", "BASE", 1, { type = "Multiplier", var = "OurShockedKills" }) })
	-- The Dancing Dervish: "While a Dancing Dervish is manifested, you have Onslaught and cannot use the original item". What the Dervishes themselves
	-- deal is in none of the game's tables, so that is told
	local out = { type = "Condition", var = "OurDervishes" }
	ours("^triggers level %d+ manifest dancing dervishes on rampage$", { flag(none("OurDervishDamage")) })
	ours("^manifested dancing dervishes die when rampage ends$", { flag("Condition:Onslaught", out) })
	ours("^cannot be used while manifested$", { flag("DisableSkill", out, { type = "SkillType", skillType = SkillType.Attack }, { type = "Condition", var = "UsingSword" }, { type = "Condition", var = "DualWielding", neg = true }) })
	return
end

if mode == "config" then
	local count, check, skillCount, skillCheck = L.count, L.check, L.skillCount, L.skillCheck
	local on = function(o) o.defaultState = true return o end      -- on by itself, as every other ground you lay: the Decompose guide showed none of its own poison (28 Dec 2026)
	local list = {
		skillCount("multiplierOurLowLifeBursts", "Minions beside the enemy that fall to Low Life each second:", "OurLowLifeBursts", "Minion Instability", "Each explodes for 15% of its maximum Life. Left empty, none is counted."),
		skillCount("multiplierOurHailChunks", "# of Hailstorm's 9 chunks of ice that hit the enemy:", "OurHailChunks", "Apocalypse", "Each Hailstorm drops 9 chunks around its target. Left empty, one of them is counted. The rest of Apocalypse counts by itself."),
		skillCount("multiplierOurMeleeHitsTaken", "Melee hits you take each second:", "OurMeleeHitsTaken", "Arctic Armour", "Each takes one of Arctic Armour's Stages and hits the attacker back, no more often than it gains Stages. Left empty, its damage counts for nothing."),
		skillCheck("conditionOurLunaris", "Is the Blessing of Lunaris up?", "OurLunaris", "Blessing of Lunaris", "It gives your Spells Extra Cold Damage, and your Cold Spells call down Moonbeams. It lasts 10 seconds and has a cooldown of 20, so this shows those moments and not a whole fight."),
		skillCheck("conditionOurGasExploded", "Do you set off the gas clouds with a Detonator Skill?", "OurGasExploded", { "Decompose", "Poison Trap", "Release Toxins", "Gas Arrow", "Gas Grenade", "Acidic Concoction", "Pestilent Volley" }, "Each cloud then explodes once. Off: the explosions count for nothing."),
		skillCount("multiplierOurDreamersPath", "Seconds between two uses of Dreamer's Path:", "OurDreamersPath", "Dreamer's Path", "It needs your Keeper of the Flame, who must come back first. Left empty, its damage counts for nothing."),
		skillCheck("conditionOurSunderFreeze", "Is the enemy Frozen each time you use Elemental Sundering?", "OurSunderFreeze", "Elemental Sundering", "It Consumes the Freeze and causes a Cold explosion. Off: that explosion counts for nothing."),
		skillCheck("conditionOurSunderIgnite", "Is the enemy Ignited each time you use Elemental Sundering?", "OurSunderIgnite", "Elemental Sundering", "It Consumes the Ignite and causes a Fire explosion. Off: that explosion counts for nothing."),
		skillCheck("conditionOurSunderShock", "Is the enemy Shocked each time you use Elemental Sundering?", "OurSunderShock", "Elemental Sundering", "It Consumes the Shock and causes a Lightning explosion. Off: that explosion counts for nothing."),
		skillCheck("conditionOurFlamewalked", "Does the enemy stand on Flamewalker's Ignited Ground?", "OurFlamewalked", "Flamewalker", "It Ignites whoever stays on it for a moment. Off: only the small chance of its first touch is counted."),
		skillCheck("conditionOurFrostflame", "Is Volatile Ice on an Ignited enemy?", "OurFrostflame", { "Frostflame", "Frostflame Nova" }, "It hits every 0.5 seconds until the Ignite ends. On means there is always one. Off: it counts for nothing."),
		skillCheck("conditionOurGalvanicOrb", "Do Galvanic Field's bolts hit the enemy?", "OurGalvanicOrb", "Galvanic Field", "The Orb is on an enemy you Shocked and fires a bolt every 0.6 seconds for 8 seconds. On means there is always one near the enemy. Off: it counts for nothing."),
		skillCount("multiplierOurHeraldKills", "Enemies beside this one that your Herald makes explode each second:", "OurHeraldKills", { "Herald of Ice", "Herald of Blood", "Herald of Thunder", "Herald of the Royal Queen" }, "Herald of Ice: enemies you Shatter. Herald of Blood and of the Royal Queen: enemies with Blood Loss you kill. Herald of Thunder: Shocked enemies you kill, each gives bolts to your next 3 Attack Hits. Left empty, they count for nothing."),
		skillCount("multiplierOurBloodLossKilled", "Blood Loss of the enemies your Herald explodes:", "OurBloodLossKilled", { "Herald of Blood", "Herald of the Royal Queen" }, "A part of it is added to each explosion's damage. Left empty, none is."),
		skillCheck("conditionOurHonourbound", "Are you Honourbound?", "OurHonourbound", "Honourbound Blade", "You are from full Valour until your Strikes have used it up, 5 for each Wave of Justice. This shows those moments and not a whole fight."),
		skillCount("multiplierOurNightCrystals", "% of Midnight Zenith's Ice Crystals that are destroyed beside the enemy:", "OurNightCrystals", "Midnight Zenith", "Each Critical Hit on a Rare or Unique enemy gives 4 Arctic Petals, and 10 make 5 Crystals. A Crystal deals its damage when it is destroyed. Left empty, none is."),
		skillCount("multiplierOurPowerChargesSpent", "Power Charges you spend each second:", "OurPowerChargesSpent", { "Moonbeam", "Abyssal Apparition" }, "Your next Hit then calls down a Moonbeam, once every 2 seconds at most. Left empty, it counts for nothing."),
		skillCount("multiplierOurBells", "# of Tempest Bells standing by the enemy:", "OurBells", "Tempest Bell", "3 at most. Each rings when your other Attacks hit it, once every 0.3 seconds at most, and is gone after 6 seconds or 10 Hits. Left empty, none stands there."),
		skillCount("multiplierOurCaltrops", "Caltrops of your Trail that the enemy walks into each second:", "OurCaltrops", "Trail of Caltrops", "A Dodge Roll or a Travel Skill scatters 3. Left empty, they count for nothing."),
		skillCount("multiplierOurLightningTaken", "Lightning Damage from Hits you take each second:", "OurLightningTaken", "Valako's Charge", "At full charge it fires a bolt, once a second at most. Left empty, it counts for nothing."),
		skillCount("multiplierOurStagWaves", "Shockwaves of your Stags that hit the enemy each second:", "OurStagWaves", "Vivid Stampede", "One Stag for each Vivid Wisp, and each lands 4 times. Left empty, they count for nothing."),
	}
	local corpses = skillCount("multiplierOurCorpsesUsed", "# of Corpses each use has beside the enemy:", "OurCorpsesUsed", { "Volatile Dead", "Bitter Dead" }, "Each becomes a core that explodes, up to the number the gem gives. Left empty, there is none and it counts for nothing.")
	local was = corpses.apply
	corpses.apply = function(val, modList, enemyModList)
		was(val, modList, enemyModList)
		if val > 0 then modList:NewMod("Condition:OurCorpsesThere", "FLAG", true, "Config") end
	end
	list[#list + 1] = corpses
	for _, x in ipairs({
		skillCount("multiplierOurHitsTaken", "Hits you take each second:", "OurHitsTaken", { "Arctic Tomb", "Runic Tempering", "Blazing Glare", "Deadly Resolve" }, "Each sets it off: Arctic Force with the Stages gained since the last Hit, Runic Tempering once every 0.4 seconds, Blazing Glare and Deadly Resolve once a second at most. Left empty, its damage counts for nothing."),
		skillCount("multiplierOurPhysicalPrevented", "Physical Damage that Armour and the like keep from you each second:", "OurPhysicalPrevented", "Iron Ward", "Iron Ward stores a part of it and deals it as a nova. Counted as used each time it is full. Left empty, it counts for nothing."),
		skillCount("multiplierOurSprintShare", "% of the time you Sprint:", "OurSprintShare", "Serpent Bearer", "It stores Venom while you do and lets it go when the Sprint ends. Counted as let go each time it is full. Left empty, it counts for nothing."),
		skillCount("multiplierOurBloodStored", "Blood that Blood Reservoir stores each second:", "OurBloodStored", "Blood Reservoir", "The Life you recover from Leech, and twice the Life of the Life Remnants you pick up. Counted as used each time it is full. Left empty, it counts for nothing."),
		skillCheck("conditionOurThornyMoves", "Does the enemy keep moving on the Thorny Ground?", "OurThornyMoves", "Briarpatch", "Thorny Ground deals its damage when it is made, and then twice a second at most to those who move on it. Off: only the first is counted."),
		skillCount("multiplierOurDreamersWrath", "Times you use Dreamer's Wrath each second:", "OurDreamersWrath", "Herald of Chayula", "It turns the Decay your Attack Hits have put on the enemy into an explosion. Left empty, it counts for nothing. The time it takes from your other Attacks is not taken off."),
		skillCheck("conditionOurAgony", "Is Inevitable Agony on the enemy?", "OurAgony", "Inevitable Agony", "When it ends the enemy loses Life equal to a part of all Hit Damage dealt to it in that time, so all Hits count for that much more. It lasts 12 seconds with a cooldown of 2, so it can always be there.", true),
	}) do list[#list + 1] = x end
	list[#list + 1] = skillCount("multiplierOurBeetleCorpses", "Corpses that Beetle Swarm Consumes each second:", "OurBeetleCorpses", "Beetle Swarm", "2 more Beetles for each, no more often than every 1.2 seconds. Left empty, only the Beetle it makes every 2 seconds by itself is counted.")
	list[#list + 1] = skillCount("multiplierOurManifestations", "# of Verisium Manifestations around you:", "OurManifestations", "Manifest Rune", "10 at most, each for 8 seconds. Left empty: as many as your Attack Hits make and as the Runic Ward you regain pays for, 30 each.")
	list[#list + 1] = skillCount("multiplierOurFoulEyes", "# of Foul Eyes around you:", "OurFoulEyes", "Foul Eye", "12 at most. Left empty: as many as your own Hits on a Rare or Unique enemy make, 20% each, for 10 seconds.")
	list[#list + 1] = skillCount("multiplierOurHusks", "# of Husks around you:", "OurHusks", "Raise Husk", "10 at most. Left empty, none is counted.")
	list[#list + 1] = skillCount("multiplierOurBloatflies", "# of Withering Bloatflies around the enemy:", "OurBloatflies", "Covenant of Ghorr", "The Covenant makes a Swarm every 2 seconds, and each stays 6 seconds. Left empty, none is counted.")
	for _, x in ipairs({
		skillCount("multiplierOurHeavyStuns", "Heavy Stuns you cause on the enemy each second:", "OurHeavyStuns", { "Anchor Drop", "Smash to Smithereens", "Impaling Blade", "Sand of the Dunes", "Bloodhound's Mark" }, "0.1 is one every 10 seconds. Each sets the skill off, as often as its cooldown lets it. Anchor Drop needs a Rare or Unique enemy. Left empty, it counts for nothing."),
		skillCount("multiplierOurFlasksUsed", "Flasks you use each second:", "OurFlasksUsed", "Geyser", "0.2 is one every 5 seconds. Each makes a Geyser that hits every 0.15 seconds for 6 seconds. Left empty, it counts for nothing."),
		skillCount("multiplierOurLifeFlasksUsed", "Life Flasks you use each second:", "OurLifeFlasksUsed", "Blood Nova", "0.1 is one every 10 seconds. Each sends out a Blood Nova, once every 4 seconds at most. Left empty, it counts for nothing."),
		skillCount("multiplierOurMoveShare", "% of the time you move:", "OurMoveShare", "Mountain's Wake", "You gain Crushing Pressure while you stand still and spend it while you move. Left empty, it counts for nothing."),
		skillCount("multiplierOurChargesSpent", "Charges you Consume each second:", "OurChargesSpent", { "Chaotic Surge", "Elemental Surge" }, "Each gives Surges, and your Projectile Attacks take them along, one of each kind at a time. Left empty, they count for nothing."),
		skillCount("multiplierOurShrineHits", "Hits of your Shrine on the enemy:", "OurShrineHits", { "Guided Meteoric Shrine", "Guided Tempest Shrine", "Guided Freezing Shrine" }, "Meteoric: how many meteors hit each time they fall, every 2.5 seconds. Tempest and Freezing: how many bolts or shards hit each second. Left empty, none is counted."),
		skillCount("multiplierOurMoltenPieces", "# of Molten Shower's 4 Projectiles that hit the enemy:", "OurMoltenPieces", "Molten Shower", "They land and explode around the enemy you hit. Left empty, one of them is counted."),
		skillCount("multiplierOurCrystalPieces", "# of Bloodmoon Crystals' 4 Fragments that hit the enemy:", "OurCrystalPieces", "Bloodmoon Crystals", "They land and explode around the enemy, which has to be Frozen and Bleeding. Left empty, one of them is counted."),
		skillCount("multiplierOurKillsBeside", "Enemies you kill beside this one each second:", "OurKillsBeside", { "Flesh Chunks", "Bone Shrapnel", "Frozen Spite", "Eonyr's Thunder" }, "Each kill sets off an explosion, a chunk of flesh or Ice Fragments. Left empty, it counts for nothing."),
		skillCount("multiplierOurPins", "Times you Pin the enemy each second:", "OurPins", "Bone Shrapnel Explosion", "0.1 is once every 10 seconds. Left empty, it counts for nothing."),
		skillCount("multiplierOurDrenches", "Times you Drench the enemy each second:", "OurDrenches", "Accelerated Growth", "0.5 is once every 2 seconds. Left empty, it counts for nothing."),
		skillCount("multiplierOurSnaps", "Times you have something to cast Snap on each second:", "OurSnaps", "Snap", "Each cast needs a Frozen, Shocked or Ignited enemy and Consumes that Ailment, or a Frostbolt of yours. Snap inflicts none of them itself, and the enemy is then immune to that Ailment for 1 second. 0.5 is once every 2 seconds. Left empty, it counts for nothing."),
		skillCount("multiplierOurIgnitesConsumed", "Ignites you Consume each second:", "OurIgnitesConsumed", "Elemental Discharge", "It goes off once a second at most. Left empty, it counts for nothing."),
		skillCount("multiplierOurFrenzySpent", "Frenzy Charges you have to spend each second:", "OurFrenzySpent", "Buried Blade", "Each Hit spends one if it can. Left empty, it counts for nothing."),
		skillCount("multiplierOurEnduranceSpent", "Endurance Charges you have to spend each second:", "OurEnduranceSpent", "Crater", "Each Slam spends one if it can. Left empty, it counts for nothing."),
		skillCount("multiplierOurEngulfedBursts", "Times Engulfed in Darkness explodes on the enemy each second:", "OurEngulfedBursts", "Grasp of Darkness", "It explodes when the enemy is Immobilised, or when it is Consumed. Left empty, it counts for nothing."),
		skillCount("multiplierOurPactLife", "Life of the Minion that Dark Pact sacrifices:", "OurPactLife", "Dark Pact", "13% of it is added to its damage. Left empty, you have no Minion: it takes your own Life and deals twice the damage."),
		on(check("conditionOurInGas", "Does the enemy stand in Corpsewade's gas?", "OurInGas", "Decompose leaves a gas cloud every 1.2 metres you travel. Off: the gas counts for nothing.")),
		count("multiplierOurGasBlasts", "Corpsewade's gas clouds you set off on the enemy each second:", "OurGasBlasts", "Detonator Skills make them explode, each cloud once. Left empty, the explosions count for nothing."),
		count("multiplierOurShockedKills", "Shocked enemies you kill beside this one each second:", "OurShockedKills", "Each kill casts Earthbound's Spark. Left empty, that Spark counts for nothing."),
		check("conditionOurDervishes", "Are the Dancing Dervishes out?", "OurDervishes", "Rampage calls them. You then have Onslaught and cannot attack with the sword. What they deal themselves is in no number the game gives."),
	}) do list[#list + 1] = x end
	for _, k in ipairs({ "Fire", "Cold", "Lightning", "Chaos", "Physical" }) do
		list[#list + 1] = skillCount("multiplierOurRemnants" .. k, k .. " Remnants you pick up beside the enemy each second:", "OurRemnants" .. k, "Explosive Transmutation", "Each sets off an explosion of that kind of damage, 2 a second at most of all kinds together. Left empty, none is counted.")
	end
	-- the second parts of "askedParts"
	local stances = { }
	for _, row in ipairs(askedParts) do
		local names, seen = { }, { }
		for _, x in ipairs(row[4]) do if not seen[x[1]] then seen[x[1]] = true names[#names + 1] = x[1] end end
		if row[1] == "stance" then
			for _, name in ipairs(names) do if not stances[name] then stances[name] = true stances[#stances + 1] = name end end
		else
			local cond = row[2]
			local x = row[1] == "check" and skillCheck("condition" .. cond, row[3], cond, names, row[5]) or skillCount("multiplier" .. cond, row[3], cond, names, row[5])
			local was = x.apply
			x.apply = function(val, modList, enemyModList)
				was(val, modList, enemyModList)
				if row[1] ~= "check" and val > 0 then modList:NewMod("Condition:" .. cond, "FLAG", true, "Config") end
				if cond == "OurEachParried" or cond == "OurEachFrenzy" then modList:NewMod("Condition:OurGore", "FLAG", true, "Config") end
			end
			list[#list + 1] = x
		end
	end
	list[#list + 1] = { var = "ourSwordStance", type = "list", label = "Stance you use your Sword Skills from:", ifSkill = stances, tooltip = "Ready Stance adds a shockwave to Sword Slash, and makes Haemorrhage start with its Final Strike. Blood Stance adds blood waves or Blood Ground, Sand Stance Sand Disks. With None these count for nothing. Cyclone's waves and disks last the first 6 seconds of a Channel.",
		list = { { val = "NONE", label = "None" }, { val = "Ready", label = "Ready Stance" }, { val = "Blood", label = "Blood Stance" }, { val = "Sand", label = "Sand Stance" } },
		apply = function(val, modList, enemyModList)
			if val == "Ready" or val == "Blood" or val == "Sand" then modList:NewMod("Condition:OurFrom" .. val, "FLAG", true, "Config") end
		end }
	list[#list + 1] = skillCount("multiplierOurAnvilHits", "Strikes that hit your Anvil beside the enemy each second:", "OurAnvilHits", "Molten Forge", "Each sends out a shockwave, once every 0.3 seconds at most, and the Anvil is gone after 6. Left empty, the shockwaves count for nothing.")
	return list
end
