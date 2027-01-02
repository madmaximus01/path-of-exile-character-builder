-- Settings switches for the 1.0 conditions our reading rules (rules.lua) use. tools/eng_patch.py copies this file
-- to Modules/OurConfig.lua and hooks it into Modules/ConfigOptions.lua. Like the calculator's own switches, each one only shows
-- when the build has a line that uses it, and each is off until the player turns it on.
local configSettings = ...

local function check(var, label, cond, tip, enemy)
	return { var = var, type = "check", label = label, [enemy and "ifEnemyCond" or "ifCond"] = cond, tooltip = tip,
		apply = function(val, modList, enemyModList)
			if enemy then
				enemyModList:NewMod("Condition:" .. cond, "FLAG", true, "Config", { type = "Condition", var = "Effective" })
			else
				modList:NewMod("Condition:" .. cond, "FLAG", true, "Config", { type = "Condition", var = "Combat" })
			end
		end }
end
local function count(var, label, multi, tip)
	return { var = var, type = "count", label = label, ifMult = multi, tooltip = tip,
		apply = function(val, modList, enemyModList)
			modList:NewMod("Multiplier:" .. multi, "BASE", val, "Config", { type = "Condition", var = "Combat" })
		end }
end
-- one that shows for a skill, not for a line that uses it
local function skillCount(var, label, multi, skill, tip)
	local c = count(var, label, multi, tip)
	c.ifMult, c.ifSkill = nil, skill
	return c
end

-- (offered where a skill can Ignite)
local function flammability()
	local c = count("multiplierOurOtherFlammability", "Flammability on the enemy from your other skills (%):", "OurOtherFlammability", "The chance to Ignite goes by all the Flammability on the enemy, from every skill. Put in the chance to Ignite your other Fire skills show. Left empty, each skill counts only its own.")
	c.ifMult, c.ifSkillFlag = nil, "inflictIgnite"
	return c
end

local function skillCheck(var, label, cond, skill, tip, enemy)
	local c = check(var, label, cond, tip, enemy)
	c.ifCond, c.ifEnemyCond, c.ifSkill = nil, nil, skill
	return c
end

-- Adaptations: kept twice, for "Double Adaptation Effect" to count them again (rules.lua)
local function adaptations(el)
	local c = count("multiplierOur" .. el .. "Adaptations", "# of " .. el .. " Adaptations you have:", "Our" .. el .. "Adaptations", "You gain one when a Hit deals you " .. el .. " Damage and that is its highest Elemental Damage. You can have 3 Adaptations in all, of the three kinds together. Each means less " .. el .. " Damage from Hits.")
	c.apply = function(val, modList, enemyModList)
		for _, name in ipairs({ "Adaptations", "AdaptationsSet" }) do
			modList:NewMod("Multiplier:Our" .. el .. name, "BASE", math.min(val, 3), "Config", { type = "Condition", var = "Combat" })
		end
	end
	return c
end

local player = {
	check("conditionOurAmbushing", "Is your Attack Ambushing?", "Ambushing", "An Attack is Ambushing if it is used while you are in Stealth and causes you to break Stealth."),
	check("conditionOurParrying", "Are you Parrying?", "Parrying"),
	check("conditionOurBlocking", "Are you Blocking (holding a block skill)?", "Blocking"),
	check("conditionOurSprinting", "Are you Sprinting?", "Sprinting"),
	check("conditionOurArchon", "Are you affected by an Archon Buff?", "AffectedByArchon", "Elemental Archon: 25% more Elemental Damage with Spells, and your Spells deal no other damage. Archon of Undeath: 25% more Undead Minion Damage. Archon of Chayula: 20% more Physical and Chaos Damage. An Archon Buff lasts 10 seconds, then you need 20 seconds before the next one. Not added here: the 25% more Damage of Ice, Flame and Lightning Archon (Spells of that element) and of Nature's Archon (Plant Skills)."),
	check("conditionOurRemnant", "Have you collected a Remnant Recently?", "CollectedRemnantRecently"),
	check("conditionOurColdInfusion", "Collected a Cold Infusion in the past 8 seconds?", "CollectedColdInfusionRecently"),
	check("conditionOurFireInfusion", "Collected a Fire Infusion in the past 8 seconds?", "CollectedFireInfusionRecently"),
	check("conditionOurLightningInfusion", "Collected a Lightning Infusion in the past 8 seconds?", "CollectedLightningInfusionRecently"),
	check("conditionOurReloaded", "Have you Reloaded Recently?", "ReloadedRecently"),
	check("conditionOurCharm", "Have you used a Charm Recently?", "UsedCharmRecently"),
	check("conditionOurNoEnemy3m", "No enemies within 3 metres?", "NoEnemyWithin3m"),
	check("conditionOurLunarBlessing", "Is Lunar Blessing up?", "OurLunarBlessingUp", "It lasts 5 seconds, and 0.2 seconds more per Rage spent on it. Its cooldown is 22 seconds."),
	check("conditionOurWalkingCalamity", "Is Walking Calamity up?", "OurWalkingCalamityUp", "It lasts 10 seconds and needs 50 Glory."),
	check("conditionOurRend", "Is Rend's Lightning buff up?", "OurRendUp", "It lasts 10 seconds and uses up a Power Charge."),
	check("conditionOurShockAndAwe", "Is Shock and Awe up?", "OurShockAndAweUp", "It lasts 10 seconds and needs 50 Glory."),
	-- (the damage taken is on the enemy, so the count is the enemy's: given to you it did nothing, and it was never shown, 26 Dec 2026)
	{ var = "multiplierOurSmelting", type = "count", label = "# of times Uruk's Smelting Fully Broke the enemy's Armour:", ifEnemyMult = "OurSmelting", tooltip = "Each time adds 5% Physical damage taken for good, up to 20%.",
		apply = function(val, modList, enemyModList)
			enemyModList:NewMod("Multiplier:OurSmelting", "BASE", val, "Config", { type = "Condition", var = "Effective" })
		end },
	{ var = "multiplierOurIgnitedSeconds", type = "count", label = "Seconds the enemy has been Ignited by you:", ifEnemyMult = "OurIgnitedSeconds", tooltip = "All its time on fire together. Melting Flames makes it take 1% increased Fire Damage for each second, for good, up to 10%. Left empty, none is counted.",
		apply = function(val, modList, enemyModList)
			enemyModList:NewMod("Multiplier:OurIgnitedSeconds", "BASE", val, "Config", { type = "Condition", var = "Effective" })
		end },
	count("multiplierOurCursesOnYou", "# of Curses on you:", "CurseOnSelf", "One, unless something lets another Curse be applied to you. Left empty, none is counted, except those your own gear puts on you."),
	count("multiplierOurDifferentSpells", "# of different Spells cast in the past 8 seconds:", "DifferentSpellsCastRecently"),
	count("multiplierOurPinnedRecently", "# of enemies Pinned in the past 8 seconds:", "EnemyPinnedRecently"),
	count("multiplierOurFrozenRecently", "# of enemies Frozen in the past 8 seconds:", "EnemyFrozenRecently"),
	count("multiplierOurIgnitedRecently", "# of enemies Ignited in the past 8 seconds:", "EnemyIgnitedRecently"),
	count("multiplierOurBlindedInPresence", "# of Blinded enemies in your Presence:", "BlindedEnemyInPresence"),
	skillCount("multiplierOurMinionDeaths", "Persistent Minions of yours that die each second:", "OurMinionDeaths", "Cast on Minion Death", "Only Persistent Minions count. Each gives Cast on Minion Death 50 Energy, more or less by the Minion's Power. Left empty, the spells inside count for nothing."),
	skillCount("multiplierOurMeleeKills", "Enemies you kill with melee attacks each second:", "OurMeleeKills", "Reaper's Invocation", "Each normal enemy gives Reaper's Invocation 30 Energy. Left empty, the spells inside count for nothing."),
	skillCount("multiplierOurShieldLost", "Energy Shield you lose to enemy hits each second:", "OurShieldLost", "Barrier Invocation", "Each 10 Energy Shield lost to a hit gives Barrier Invocation 1 Energy, before its increased Energy gained. Left empty, the spells inside count for nothing."),
	skillCount("multiplierOurBlocks", "Hits you block each second:", "OurBlocks", { "Cast on Block", "Tul's Avalanche" }, "Each gives Cast on Block 25 Energy, before its increased Energy gained, and two give Tul's Avalanche a Seal. Left empty, Cast on Block works it out from your chance to block and the attacks of one enemy, and Tul's Avalanche has no Seals."),
	-- (26 Dec 2026: lines that counted for nothing; what they leave open is asked here)
	count("multiplierOurNebulochShare", "% of your Attacks with an Endurance Charge to use up (Nebuloch):", "OurNebulochShare", "Each Attack uses up one Endurance Charge and gains 150% of its damage as Chaos damage. 100 means every Attack finds one. Left empty, none does."),
	check("conditionOurInManaTempest", "Are you standing in Mana Tempest?", "OurInManaTempest", "The storm drains your Mana all the time and ends when you leave it or run out of Mana. The Thaumic Draw gives its benefits to your Attacks as well."),
	count("multiplierOurOlrovasara", "Maximum Lightning Damage Olrovasara has gained:", "OurOlrovasara", "Each Hit adds the enemy's Power for 20 seconds, up to 500 in all. A boss has 20 Power, so 25 Hits within 20 seconds give the full 500. Left empty, none is counted."),
	count("multiplierOurMissingConcentration", "% of the enemy's Concentration that is missing:", "OurMissingConcentration", "Your Hits break it. No Mercy gives its full bonus at 100, half of it at 50. Left empty, none is missing."),
	count("multiplierOurGloryConsumed", "Glory used up in the past 6 seconds:", "OurGloryConsumed", "Thrill of the Fight gives 3% increased Attack Damage for each, up to 60%, so 20 Glory is enough. Left empty, none is counted."),
	adaptations("Fire"),
	adaptations("Cold"),
	adaptations("Lightning"),
	-- (read in CalcSetup and CalcActiveSkill: tools/eng_patch.py; headless.lua shows it for "+1 to Level of all Corrupted Skill Gems")
	{ var = "ourGemsCorrupted", type = "check", label = "Are your Skill Gems Corrupted?", ifCond = "GemCorrupted", tooltip = "For lines about Corrupted Gems, such as +1 to Level of all Corrupted Skill Gems. A gem above level 20 counts as Corrupted by itself; for the others your build does not say. On: every gem you socketed is.", apply = function() end },
	-- (26 Dec 2026, the second round: gem lines nothing counted and nothing asked about)
	skillCheck("conditionOurFirestormInfused", "Firestorm Fire-Infused?", "OurFirestormInfused", "Firestorm", "Fire Infusion grants 100% more Damage. Each cast uses up one Fire Infusion. Not counted: the bolts also fall twice as fast, over a larger area."),
	skillCheck("conditionOurHeatConsumed", "Do your shots consume Heat?", "OurHeatConsumed", { "Explosive Grenade", "Cluster Grenade", "Incendiary Shot" }, "Explosive and Cluster Grenade consume Heat if possible to Gain 50% of damage as Fire damage. Incendiary Shot consumes it for 100% more Ignite Magnitude."),
	skillCheck("conditionOurOvergrown", "Are your Plants Overgrown?", "OurOvergrown", { "Thrashing Vines", "Vine Arrow", "Brambles" }, "Overgrown Plants deal 50% more damage. The Skill that makes the Plants does not do this itself: another one has to, such as Thunderstorm."),
	skillCheck("conditionOurEmergencyReload", "Are your bolts Empowered by Emergency Reload?", "OurEmergencyReload", "Emergency Reload", "Empowered bolts deal more damage. It Empowers one clip of each kind and has a cooldown of 45 seconds, so this shows your best moments, not a whole fight."),
	skillCheck("conditionOurOverpoweringFury", "Heavy Stunned an enemy in the past 5 seconds (Overpowering Fury)?", "OurOverpoweringFuryUp", "Overpowering Fury", "Gain 25% of Damage as Physical Damage for 5 seconds on Heavy Stunning an enemy with Supported Skills."),
	skillCount("multiplierOurBuriedBlades", "# of Buried Blades within 2 metres (Galvanising Blades):", "OurBuriedBlades", { "Galvanising Blades I", "Galvanising Blades II" }, "Each Supported Buried Blade near you gives more Melee damage with Melee Weapons. 5 Blades is the most that count."),
	skillCount("multiplierOurFrostBombPulses", "# of Frost Bomb pulses that hit the enemy:", "OurFrostBombPulses", "Frost Bomb", "Initially applies 30% Elemental Exposure and 2% Exposure per pulse, up to a maximum of 50%, which takes 10 pulses. Half of it on a Unique enemy or a boss. Left empty, 30% is counted."),
	skillCount("multiplierOurBloodstoneLances", "# of Bloodstone Lances on the enemy:", "OurBloodstoneLances", "Shattering Spite", "Explosions deal 20% more Damage per Bloodstone Lance. An enemy can have up to 30."),
	skillCount("multiplierOurDamagingSkills", "# of damaging Skills you used Recently (Ruzhan):", "OurDamagingSkills", "Ruzhan, the Blazing Sword", "Ruzhan deals 10% more damage for each damaging Skill you've used Recently."),
	skillCount("multiplierOurCorpsesPerUse", "# of Corpses each use consumes (Pervasive Profanity):", "OurCorpsesPerUse", "Pervasive Profanity", "Supported Skills deal 5% more Chaos Damage for each Corpse consumed, up to 10 Corpses."),
	skillCheck("conditionOurCurseHalfExpired", "Has at least half of the Curse's duration expired (Hexblast)?", "OurCurseHalfExpired", "Hexblast", "Deals 200% more damage if at least 50% of removed Curse duration had expired."),
	skillCount("multiplierOurTotemsNear", "# of other allied Totems near the Totem (Cirel's Cultivation):", "OurTotemsNear", "Cirel's Cultivation", "The Totem deals 10% more damage per allied Totem within 4 metres, up to 5 Totems."),
	skillCount("multiplierOurVoltaicCharge", "Voltaic Charge used up by each use (Volt):", "OurVoltaicCharge", "Volt", "Gain 1% of Damage as extra Lightning Damage per Voltaic Charge consumed. You gain 4 per metre travelled, up to 40."),
	{ var = "ourCycloneElement", type = "list", label = "Element of your Cyclone:", ifSkill = "Cyclone", tooltip = "A Cyclone that passes over Ignited, Chilled or Shocked Ground takes on that Element and Gains 50% of damage as damage of that Type.",
		list = { { val = "NONE", label = "None" }, { val = "Fire", label = "Fire" }, { val = "Cold", label = "Cold" }, { val = "Lightning", label = "Lightning" } },
		apply = function(val, modList, enemyModList)
			if val == "Fire" or val == "Cold" or val == "Lightning" then modList:NewMod("Condition:Cyclone" .. val, "FLAG", true, "Config") end
		end },
	skillCount("multiplierOurPillars", "# of Earthen Pillars standing (Earthshatter's Quality):", "OurPillars", "Earthshatter", "The gem's Quality gives more Damage with Hits for each Earthen Pillar. No more count than the gem's own limit."),
	skillCheck("conditionOurPrimalBounty", "Is the Skill Empowered by Primal Bounty?", "OurPrimalBounty", "Primal Bounty", "Empowers the next Projectile Skill you use after a Dodge Roll that consumes a Primal Owl Feather: it Gains part of its Damage as Extra Cold Damage. Its 2 additional Projectiles are not counted."),
	check("conditionOurCompanionsHitMarked", "Do your Companions hit your Marked targets?", "OurCompanionsHitMarked", "Companions gain Onslaught for 4 seconds on Hitting your Marked targets. Onslaught gives 20% increased Skill Speed."),
	check("conditionOurWardToSpend", "Do your Attacks have Runic Ward to spend?", "OurWardToSpend", "Attacks spend 5% of your maximum Runic Ward if possible to gain that much added Physical damage. It counts while you have the Ward to pay for it."),
	skillCheck("conditionOurStunBuildup", "Do you have Stun Buildup on you (Retaliate)?", "OurStunBuildup", { "Retaliate I", "Retaliate II" }, "Supported Skills deal more Attack Damage while you have Stun Buildup, which you get from Hits you take."),
	skillCount("multiplierOurShieldChargeRun", "% of Shield Charge's full distance travelled:", "OurShieldChargeRun", "Shield Charge", "Deals up to 100% more Damage, based on the distance travelled. 100 means the whole run. Left empty, none is counted."),
	skillCount("multiplierOurSlicingCharges", "# of Frenzy Charges used on Slicing Winds:", "OurSlicingCharges", "Slicing Winds", "The Buff grants Added Physical damage to Sword Attacks per Frenzy Charge Consumed, up to your maximum Frenzy Charges."),
	skillCheck("conditionOurFirstShard", "Is it Eye of Winter's first Hit on the enemy?", "OurFirstShard", "Eye of Winter", "Each use of this Skill deals 400% more damage with its first Hit against each enemy. All its later Hits are without it."),
	skillCheck("conditionOurHowlFrozen", "Is the enemy Frozen when you use Arctic Howl?", "OurHowlFrozen", "Arctic Howl", "Then it Empowers one Attack per 5 enemy Power with added Cold damage: 4 Attacks against a boss, each time you use it. Each Skill's damage is shown as if all 4 of them are that Skill's."),
	skillCount("multiplierOurRiteStages", "Rite of Restoration's Stages:", "OurRiteStages", "Rite of Restoration", "Each Stage grants more Armour, Evasion and Energy Shield and some Life Regeneration while you stand in the Sigil. It gains one when you Spend 35% of your maximum Mana there, up to 4."),
	skillCheck("conditionOurNavirasWell", "Is Navira's Well up?", "OurNavirasWell", "ESRechargeForceRestartWaterDjinn", "Navira's Command: your Energy Shield starts to Recharge at once, and faster, for 6 seconds."),
	-- (27 Dec 2026: supports whose more damage nothing counted and nothing asked about; tools/eng_patch.py)
	skillCount("multiplierOurTrapsBefore", "# of Traps Triggered before this one (Chain Reaction):", "OurTrapsBefore", "Chain Reaction", "Supported Skills deal 10% more Damage for each previous Trap Triggered when leaving Stealth. Left empty, none is counted: that is the first Trap."),
	skillCheck("conditionOurMinionsRevived", "Have the Minions Revived Recently?", "OurMinionsRevived", { "Crazed Minions", "From the Icy Brink" }, "Only then does the Support give them more damage."),
	skillCheck("conditionOurHaveInfusion", "Do you have the Infusion your Inhibitor needs?", "OurHaveInfusion", { "Infusion Inhibitor", "Fire Inhibitor", "Cold Inhibitor", "Lightning Inhibitor" }, "Infusion Inhibitor: any Infusion. The others: a Fire, Cold or Lightning Infusion, as their names say. The Supported Skill does not use it up."),
	skillCheck("conditionOurPracticalMagic", "Heavy Stunned an enemy in the past 8 seconds (Practical Magic)?", "OurPracticalMagicUp", "Practical Magic", "Gain 15% more Spell damage for 8 seconds on Heavy Stunning an enemy with Supported Skills."),
	skillCheck("conditionOurOverchannel", "Is Overchannel up?", "OurOverchannelUp", "Overchannel", "You gain it after Channelling Supported Skills for 1.5 seconds. It grants Skills 15% more damage."),
	skillCheck("conditionOurAligned", "Do you Attack in the indicated direction (Alignment)?", "OurAligned", { "Alignment I", "Alignment II" }, "Supported Skills deal more Projectile Damage in the one of four directions they indicate. It changes each time you match it."),
	skillCount("multiplierOurHonedEdge", "# of Honed Edge on you (Sharpened Blades):", "OurHonedEdge", "Sharpened Blades", "You gain one for 8 seconds when a Supported Skill Dismembers a target. Each grants 10% of damage Gained as Physical damage, up to 3."),
	skillCount("multiplierOurCommandsUsed", "# of different Command Skills used in the past 15 seconds:", "OurCommandsUsed", "Varashta's Blessing", "Supported Skills deal 10% more Damage for each."),
	skillCount("multiplierOurTasaliosRhythm", "Stacks of Tasalio's Rhythm:", "OurTasaliosRhythm", "Tasalio's Rhythm", "Each Perfect Timing gives one, up to 3, and one failed loses them all. Each means 15% more Damage and a shorter Perfect Timing window."),
	skillCount("multiplierOurSplintered", "# of times your Totem has splintered:", "OurSplintered", { "Splinter Totem I", "Splinter Totem II" }, "Each time means less damage for each Totem, up to 2 times. The damage shown is one Totem's."),
	skillCount("multiplierOurAttackCrits", "# of times your Attacks Critically Struck Recently (Viridi's Lead):", "OurAttackCrits", "Viridi's Lead", "Each gives your Companion 10% increased Critical Hit Chance and 5% increased Critical Bonus. 10 is the most that count."),
	check("conditionOurExtractedImpale", "Have your Hits Extracted Impale in the past 8 seconds?", "OurExtractedImpale"),
	skillCount("multiplierOurHeraldOverkill", "Overkill damage of your killing hits (Herald of Ash):", "OurHeraldOverkill", "Herald of Ash", "Overkill is what a killing Hit deals beyond the Life the enemy had left. Herald of Ash Ignites the enemies around it as though a part of that had hit them. It only does so when the Overkill is at least 20% of the enemy's maximum Life. Left empty, that burn is not counted."),
	skillCount("multiplierOurExtractShare", "% of your Attack Hits that Extract an Impale:", "OurExtractShare", { "Impale", "Whirling Blades", "Ethereal Knives", "Bonestorm", "Cluster Trap", "Graven Stakes", "His Vile Intrusion", "Impaling Blade" }, "An Impale stores 30% of the Physical damage of the Hit that left it, and one of your other Attacks takes it off as added damage. Your build's strongest Impale is counted. 100 means every such Hit that can finds one: no more than the Skill that leaves them makes, shared between your Attacks. A Skill that Impales does not Extract. Left empty, none does."),
	count("multiplierOurImpalesExtracted", "# of Impales you have Extracted in the past 8 seconds:", "OurImpalesExtracted", "Torturer's Thrill gives 4% increased Impale Magnitude for each, up to 40%, so 10 is enough. Left empty, none is counted."),
	count("multiplierOurNecroticPoisons", "# of Necrotic Poisons on the enemy:", "OurNecroticPoisons", "Necrosectomy gives 15% increased Impale Magnitude for each, up to 45%, so 3 is enough. Left empty, none is counted."),
	check("conditionOurInflictedAilment", "Inflicted a Damaging Ailment in the past 8 seconds?", "OurInflictedAilment", "Bleeding, Poison and Ignite are the Damaging Ailments."),
	skillCount("multiplierOurContagionSpreads", "# of times Contagion has spread:", "OurContagionSpreads", "Contagion", "The Debuff deals 100% more Damage for each time it has spread, up to 300%. Left empty, none is counted: that is the enemy you cast it on."),
	skillCheck("conditionOurThrillOfTheKill", "Is Thrill of the Kill up?", "OurThrillOfTheKill", { "Thrill of the Kill I", "Thrill of the Kill II" }, "Culling a Shocked or Electrocuted target with the Supported Skill grants you Damage Gained as extra Lightning Damage and increased Shock chance for 8 seconds."),
	skillCount("multiplierOurCooldownSkills", "# of different Skills with a Cooldown used (Uhtred):", "OurCooldownSkills", "Uhtred's Constellation", "Supported Skills deal 8% more Damage for each different Skill with a Cooldown you have used in the past 8 seconds."),
	skillCount("multiplierOurCombustPower", "Power of the Corpse that Combusts (Infernal Cry):", "OurCombustPower", "Infernal Cry", "Combust deals 10% more Fire Damage per 1 Power of the exploding Corpse."),
	{ var = "multiplierOurVolcanoStages", type = "count", label = "Volcano: Stages when you let go:", ifSkill = "Volcano", tooltip = "The Eruption deals 150% more damage for each Stage after the first, up to 4 Stages. The later Projectile sprays do not change. Left empty, 1 is counted.",
		apply = function(val, modList, enemyModList)
			modList:NewMod("Multiplier:OurVolcanoExtraStages", "BASE", math.max(math.min(val, 4) - 1, 0), "Config", { type = "Condition", var = "Combat" })
		end },
	{ var = "ourRunicInflux", type = "list", label = "Runic Influx:", ifCond = "OurInfluxHigh", tooltip = "It moves between 40% and 10% less damage taken from hits and back, 10 seconds each way, and the other way round for damage over time. The average of both is 25% less.",
		list = { { val = "AVERAGE", label = "On average" }, { val = "High", label = "Best against hits" }, { val = "Low", label = "Best against damage over time" } },
		apply = function(val, modList, enemyModList)
			if val == "High" or val == "Low" then modList:NewMod("Condition:OurInflux" .. val, "FLAG", true, "Config") end
		end },
	{ var = "ourTotemsReplaced", type = "float", label = "Totems you place each second (they explode):", ifSkill = "Tawhoa's Vengeance", tooltip = "Tawhoa's Tending: a Totem explodes when it dies, and the one over your Totem limit does when you place the next. Left empty, you place them as fast as you can without a pause.", apply = function() end },
	{ var = "multiplierOurEmbers", type = "count", label = "# of Embers fired together (Ember Fusillade):", ifSkill = "Ember Fusillade", tooltip = "Each Ember deals 5% more Damage for each one fired before it, and the Quality adds to that. This shows the average Ember of the volley. Left empty, 1 is counted.",
		apply = function(val, modList, enemyModList)
			modList:NewMod("Multiplier:OurEmbersBefore", "BASE", math.max(val - 1, 0), "Config", { type = "Condition", var = "Combat" })
		end },
	skillCount("multiplierOurTotemPowerCharges", "# of Power Charges each Spell Totem consumed:", "OurTotemPowerCharges", "Spell Totem", "Socketed Skills deal 20% more damage per Power Charge Consumed. Each Totem takes 3 Charges in all, Power or Endurance."),
	skillCount("multiplierOurBellHits", "# of Hits the Bell has taken (Tempest Bell's Quality):", "OurBellHits", "Tempest Bell", "The gem's Quality gives the Shockwave more Damage per Hit taken by the Bell. A Bell takes 10 Hits."),
	skillCheck("conditionOurBellIgnited", "Is the Bell Ignited (Tempest Bell)?", "OurBellIgnited", "Tempest Bell", "The Shockwave Gains 30% of Physical Damage as Extra Damage of each Type matching an Elemental Ailment on the Bell. Ignite gives Fire."),
	skillCheck("conditionOurBellChilled", "Is the Bell Chilled or Frozen (Tempest Bell)?", "OurBellChilled", "Tempest Bell", "The Shockwave Gains 30% of Physical Damage as Extra Damage of each Type matching an Elemental Ailment on the Bell. Chill and Freeze give Cold."),
	skillCheck("conditionOurBellShocked", "Is the Bell Shocked or Electrocuted (Tempest Bell)?", "OurBellShocked", "Tempest Bell", "The Shockwave Gains 30% of Physical Damage as Extra Damage of each Type matching an Elemental Ailment on the Bell. Shock and Electrocute give Lightning."),
	-- (27 Dec 2026: every skill gem gone through)
	skillCount("multiplierOurWhirlHits", "# of Whirling Assault's Strikes that hit the enemy:", "OurWhirlHits", "Whirling Assault", "One use is a series of spinning Strikes, and the gem does not say how many. Left empty, one of them is counted, so the real damage is higher."),
	skillCheck("conditionOurLocusBroken", "Is Frozen Locus's Ice Crystal destroyed each time?", "OurLocusBroken", "Frozen Locus", "The Crystal explodes only when it is destroyed, by you or by enemies. Off: the explosion counts for nothing."),
	skillCount("multiplierOurZombieShare", "% of your Raised Zombies made from Power Charges:", "OurZombieShare", "Raise Zombie", "Zombies made from a Power Charge are Empowered and deal much more damage. Each comes with two that are not, so 33 is usual when you only use Power Charges. Left empty, none is Empowered."),
	skillCheck("conditionOurOaksworn", "Are you on an Oaksworn Path?", "OurOaksworn", "Oaksworn Flame", "Standing on one gives you Extra Fire Damage. They fade after 4 seconds and come back 8 seconds later."),
	skillCheck("conditionOurBastion", "Do you have the Bastion of Light Buff?", "OurBastion", "Bastion of Light", "It comes after you have stood still for a while and lasts 8 seconds."),
	skillCount("multiplierOurTombStages", "Arctic Tomb's Stages:", "OurTombStages", "Arctic Tomb", "Each Stage gives more Armour, 10 at most. A Hit takes them all."),
	skillCount("multiplierOurPuppetSpells", "# of different Spells your Puppets have cast:", "OurPuppetSpells", "Idle Hands", "In the past 20 seconds. Each gives you Skill Speed."),
	skillCount("multiplierOurStandardStages", "Extra Stages of the Standard's Whirlwinds:", "OurStandardStages", "Maraketh Standard", "A Whirlwind gains one a second while a Banner stands, up to 2 extra. Each makes its Collapse deal far more."),
	{ var = "conditionOurKalguurBuff", type = "check", label = "Do you have the Kalguuran Standard's Buff?", ifSkill = "Kalguuran Standard", tooltip = "An exploding Runemark gives it to you and Allies close to it for 4 seconds: 10% of Damage Gained as Extra Lightning Damage.",
		apply = function(val, modList) modList:NewMod("DamageGainAsLightning", "BASE", 10, "Kalguuran Standard", { type = "Condition", var = "Combat" }) end },
	{ var = "conditionOurKaruiBuff", type = "check", label = "Do you have the Karui Standard's Buff?", ifSkill = "Karui Standard", tooltip = "A shattered Protrusion gives it to you and Allies within 3 metres for 8 seconds: +4 to Total Armour per 10 Item Armour on your Equipped Armour Items.",
		apply = function(val, modList) modList:NewMod("ArmourTotal", "BASE", 4, "Karui Standard", { type = "Condition", var = "Combat" }, { type = "PerStat", stat = "ArmourOnAllArmourItems", div = 10 }) end },
	{ var = "conditionOurMarakethBuff", type = "check", label = "Do you have the Maraketh Standard's Buff?", ifSkill = "Maraketh Standard", tooltip = "A collapsing Whirlwind gives it to you and Allies within 3 metres for 8 seconds: +4 to Total Evasion per 10 Item Evasion on your Equipped Armour Items.",
		apply = function(val, modList) modList:NewMod("EvasionTotal", "BASE", 4, "Maraketh Standard", { type = "Condition", var = "Combat" }, { type = "PerStat", stat = "EvasionOnAllArmourItems", div = 10 }) end },
	{ var = "multiplierOurJudgementStages", type = "count", label = "Kelari's Judgement: Stages when you let go:", ifCond = "OurJudgementPicked", tooltip = "125% more Damage with Hits for each Stage after the first, up to 4 Stages. Left empty, 1 is counted.",
		apply = function(val, modList, enemyModList)
			modList:NewMod("Multiplier:OurJudgementExtraStages", "BASE", math.max(math.min(val, 4) - 1, 0), "Config", { type = "Condition", var = "Combat" })
		end },
	-- (27 Dec 2026: what passives that counted for nothing leave open)
	count("multiplierOurDifferentAttacks", "# of different Attacks used in the past 8 seconds:", "OurDifferentAttacks", "Instant ones do not count. Left empty, none is counted."),
	{ var = "multiplierOurDarkness", type = "count", label = "Darkness you spend on each Ambush:", ifCond = "OurDarknessAsked", tooltip = "An Ambushing Attack spends all your Darkness and deals 2% more damage for each. You can hold 30, and more with some passives and items. It counts while your Attack is Ambushing. Left empty, none is counted.",
		apply = function(val, modList, enemyModList)
			-- (what you hold, 30 at most, and what it counts as: more with "count as consuming increased amount of Darkness")
			modList:NewMod("Multiplier:OurDarknessHeld", "BASE", val, "Config", { type = "Condition", var = "Combat" })
			modList:NewMod("Multiplier:OurDarkness", "BASE", 1, "Config", { type = "Multiplier", var = "OurDarknessHeld", limitVar = "OurDarknessMax" })
			modList:NewMod("Multiplier:OurDarknessMax", "BASE", 30, "Config")
			modList:NewMod("Damage", "MORE", 2, "Darkness", ModFlag.Attack, 0, { type = "Multiplier", var = "OurDarkness" }, { type = "Condition", var = "Ambushing" })
		end },
	count("multiplierOurDarknessSpent", "Darkness you spent in the past 8 seconds:", "OurDarknessSpent", "Commandments of Silence gives 1% increased Chaos Damage for each, up to 30%. Left empty, none is counted."),
	count("multiplierOurSpellsEchoed", "# of Spells Echoed Recently:", "OurSpellsEchoed", "Infinite Incantation gives 6% increased Cast Speed for each, up to 30%, so 5 is enough. Left empty, none is counted."),
	count("multiplierOurHazardSeconds", "Seconds your Hazard was armed before it went off:", "OurHazardSeconds", "Each second adds 25% Critical Damage Bonus, up to 100%, so 4 is enough. Left empty, none is counted."),
	count("multiplierOurShapeshiftedSeconds", "Seconds you were Shapeshifted before you turned back:", "OurShapeshiftedSeconds", "Boon of the Beast gives 10% increased Spell Damage for each, up to 80%, for 8 seconds once you are Human again. Left empty, none is counted."),
	count("multiplierOurGlorySkills", "# of times you used a Skill that needs Glory in the past 6 seconds:", "OurGlorySkills", "Each lets your damage Penetrate 20% Elemental Resistances. Left empty, none is counted."),
	count("multiplierOurPowerShare", "% of your Spells with a Power Charge to use up (Price of Power):", "OurPowerShare", "Each Spell uses up one Power Charge and deals 40% more Damage. 100 means every Spell finds one. Left empty, none does."),
	count("multiplierOurHitsRecently", "# of times you have Hit an enemy Recently:", "OurHitsRecently", "Strike Fast gives 5% increased Magnitude of Bleeding for each, up to 50%, so 10 is enough. Left empty, none is counted."),
	count("multiplierOurMissingMana", "% of your Mana that is missing:", "OurMissingMana", "Force of Will makes Arcane Surge stronger for each ten percent. Left empty, your Mana is full."),
	count("multiplierOurMissingLife", "% of your Life that is missing:", "OurMissingLife", "Wildwood Persistence gives 10% increased Life Recovery Rate for each 5%. Left empty, your Life is full."),
	count("multiplierOurSatiated", "# of Satiated stacks you have:", "OurSatiated", "Each gives 2% of Damage as Extra Physical Damage and 1% increased maximum Life. 10 is the most, and they last 8 seconds. Left empty, none is counted."),
	count("multiplierOurJade", "# of Jade stacks you have:", "OurJade", "You gain one every second. Each gives 1% additional Physical Damage Reduction, and 10 is the most. Left empty, none is counted."),
	{ var = "multiplierOurPuppetStacks", type = "count", label = "# of Puppet Master stacks you have:", ifCond = "OurPuppetAsked", tooltip = "Each lasts 8 seconds and gives your Minions 3% increased Skill Speed and 10% increased damage with Command Skills. 5 is the most unless a line says more. Left empty, none is counted. Not counted: how much faster you give the Commands.",
		apply = function(val, modList, enemyModList)
			modList:NewMod("Multiplier:OurPuppetStacks", "BASE", val, "Config", { type = "Condition", var = "Combat" })
			modList:NewMod("Multiplier:OurPuppetMax", "BASE", 5, "Config")
			local stacks = { type = "Multiplier", var = "OurPuppetStacks", limitVar = "OurPuppetMax", actor = "parent", limitActor = "parent" }
			for _, share in ipairs({ { 1 }, { 0.01, { type = "Multiplier", var = "OurPuppetEffect", actor = "parent" } } }) do      -- (its own effect, and what is added to it)
				modList:NewMod("MinionModifier", "LIST", { mod = modLib.createMod("Speed", "INC", 3 * share[1], "Puppet Master", stacks, share[2]) }, "Puppet Master")
				modList:NewMod("MinionModifier", "LIST", { mod = modLib.createMod("Damage", "INC", 10 * share[1], "Puppet Master", { type = "Condition", var = "CommandableSkill" }, stacks, share[2]) }, "Puppet Master")
			end
		end },
	count("multiplierOurFlameTraining", "# of Flame Training stacks you have:", "OurFlameTraining", "Your Keeper of the Flame's Melee Hits give them to you. Each lets your Attacks Gain 4% of Damage as Extra Chaos Damage, and 5 is the most. Left empty, none is counted."),
	count("multiplierOurKeeperTraining", "# of Flame Training stacks your Keeper of the Flame has:", "OurKeeperTraining", "Your Melee Hits give them to it. Each lets its Attacks Gain 4% of Damage as Extra Chaos Damage, and 5 is the most. Left empty, none is counted."),
	count("multiplierOurDruidicProwess", "# of Druidic Prowess stacks you have:", "OurDruidicProwess", "Each gives 10% increased Skill Speed for 10 seconds, and 3 is the most. Left empty, none is counted."),
	check("conditionOurMasterOfTheArena", "Are you the Master of the Arena?", "OurMasterOfTheArena", "Your Bleeding deals its damage 15% faster, and you have 15% increased Skill Speed and 30% increased Armour and Evasion Rating. It takes the place of Champion of Sarn and Champion of Theopolis."),
	check("conditionOurMountainsTeachings", "Do you have Mountain's Teachings?", "OurMountainsTeachings", "Attacks you use yourself deal 15% more damage and you have 50% more Stun Threshold. Not counted: small Hits deal 40% less damage to you."),
	check("conditionOurConsumedBleeding", "Have you Consumed Bleeding Recently?", "OurConsumedBleeding"),
	check("conditionOurTwoOfferings", "Do you have two different Offerings active?", "OurTwoOfferings", "Lust for Sacrifice gives your Minions more damage while at least two different Offerings are up."),
	check("conditionOurDefiler", "Do you have Defiler?", "OurDefiler", "Bones of Corpses circle you. While you have any, your Spells deal 10% more Physical damage. You gain it from Corpses: Crypt Keeper takes one every 3 seconds."),
	check("conditionOurChampionOfSarn", "Are you the Champion of Sarn?", "OurChampionOfSarn", "10% increased Skill Speed and 30% increased Evasion Rating for 8 seconds after you enter a Sand Stance."),
	check("conditionOurChampionOfTheopolis", "Are you the Champion of Theopolis?", "OurChampionOfTheopolis", "Your Bleeding deals its damage 10% faster and you have 30% increased Armour for 8 seconds after you enter a Blood Stance."),
	check("conditionOurSoaringGround", "Are you standing on Soaring Ground?", "OurSoaringGround", "30% increased Evasion Rating, 40% increased damage while on Full Life, and Onslaught."),
	check("conditionOurParriedMelee", "Is it the Projectile Attack after Parrying a Melee Hit?", "OurParriedMelee", "Only that next Attack gets the bonus, so this shows it and not a whole fight."),
	check("conditionOurParriedProjectile", "Is it the Melee Attack after Parrying a Projectile?", "OurParriedProjectile", "Only that next Attack gets the bonus, so this shows it and not a whole fight."),
	check("conditionOurAncestralUse", "Is this use Ancestrally Boosted?", "OurAncestralUse", "Your passive or item says when. Guided Hand boosts the next Attack after you Heavy Stun a Rare or Unique enemy; Kaom's Blessing boosts the next Fire Spell after a Warcry. 30% more damage and 25% increased Area of Effect, for all but Strikes. Only that one use, so this shows it and not a whole fight. Not counted: the two spirits that Echo a boosted Strike."),
	check("conditionOurVampiricUse", "Is this Strike Vampirically Boosted?", "OurVampiricUse", "30% more Physical damage, and 30% of it is Leeched as Life. Only that one Strike, so this shows it and not a whole fight."),
	{ var = "ourTrapOrder", type = "list", label = "Which Trap set off by breaking Stealth is it:", ifCond = { "OurTrap1", "OurTrap2", "OurTrap3" }, tooltip = "The first, second and third Trap that you set off by breaking Stealth each get a different bonus.",
		list = { { val = "NONE", label = "None of them" }, { val = "1", label = "The first" }, { val = "2", label = "The second" }, { val = "3", label = "The third" } },
		apply = function(val, modList, enemyModList)
			if val == "1" or val == "2" or val == "3" then modList:NewMod("Condition:OurTrap" .. val, "FLAG", true, "Config", { type = "Condition", var = "Combat" }) end
		end },
}
local enemy = {
	flammability(),
	check("conditionOurEnemyHighAlert", "Is the enemy on High Alert?", "HighAlert", "Enemies on High Alert have 30% increased Detection Range and move around much more than usual if they cannot find you.", true),
	check("conditionOurEnemyUndead", "Is the enemy Undead?", "Undead", nil, true),
	check("conditionOurEnemyDemon", "Is the enemy a Demon?", "Demon", nil, true),
	check("conditionOurEnemyConstruct", "Is the enemy a Construct?", "Construct", nil, true),
	check("conditionOurEnemyBeast", "Is the enemy a Beast?", "Beast", nil, true),
	{ var = "multiplierOurJolts", type = "count", label = "# of Jolts on the enemy (Prolonged Electrocution):", ifEnemyMult = "OurJolts", tooltip = "An enemy gains 1 for each second it is Electrocuted by a Supported Skill, up to 6. Each means 5% increased Lightning Damage taken.",
		apply = function(val, modList, enemyModList)
			enemyModList:NewMod("Multiplier:OurJolts", "BASE", val, "Config", { type = "Condition", var = "Effective" })
		end },
	skillCheck("conditionOurJaggedGround", "Is the enemy on your Jagged Ground?", "OurOnJaggedGround", "Unstable Ground", "Enemies in Jagged Ground created by Supported Skills take 20% increased Damage. The ground lasts 4 seconds.", true),
	check("conditionOurCompanionKilled", "Has your Companion killed Recently?", "OurCompanionKilled"),
	check("conditionOurOnIgnitedGround", "Is the enemy on Ignited Ground?", "OurOnIgnitedGround", nil, true),
	check("conditionOurBloodBoils", "Does the enemy have Blood Boils?", "OurBloodBoils", nil, true),
	check("conditionOurHaunted", "Is the enemy Haunted?", "OurHaunted", "Enemies within 2 metres of your Shades are. Bleeding, Poison and Ignite deal 10% more damage to them.", true),
	skillCheck("conditionOurEasyTarget", "Is the enemy an Easy Target?", "OurEasyTarget", "Punch Through", "A Supported Skill that Knocks Back the enemy makes the next Projectile Attack Hit deal 15% increased damage. Only that one Hit, so this shows it and not a whole fight.", true),
}

-- the calculator's own switches that ask the wrong thing (26 Dec 2026): shown when a line needs YOUR Hits; two switches with one name;
-- Valour, which banners use no more: "Valour grants 1% more Armour and Evasion per 1 Valour" (the maths: tools/eng_patch.py)
for _, v in ipairs(configSettings) do
	if v.var == "conditionTotemsHitRecently" then v.ifCond = "TotemsHitRecently"
	elseif v.var == "conditionEnemyExitedPresenceRecently" and v.ifEnemyCond == "EnteredPresenceRecently" then v.var = "conditionEnemyEnteredPresenceRecently"
	elseif v.var == "conditionHaveEnergyShield" then v.label, v.tooltip = "Do you have ^x88FFFFEnergy Shield?", "On by itself when your maximum Energy Shield is above 0. Switch it off to see the numbers with the shield broken."
	elseif v.var == "conditionHaveTotem" then v.tooltip = "On by itself when your build has a Totem Skill switched on. Switch it off to see the numbers without a Totem."
	elseif v.var == "risingTempestFire" or v.var == "risingTempestCold" or v.var == "risingTempestLightning" then
		v.label, v.tooltip = "Another " .. v.var:sub(14) .. " Skill in the past 8 seconds?", "Rising Tempest counts the elements of the Skill it is on by itself. Tick this when you also use a " .. v.var:sub(14) .. " Skill. One element counts once."
	elseif v.var == "multiplierImpalesOnEnemy" then v.tooltip = "Left empty: the most an enemy can hold when a Skill of yours leaves Impales, none when no Skill does."
	elseif v.var == "conditionEnemyHasOpenWeakness" then
		-- (the game's keyword help: they "take 20% more damage from you". the calculator only had the lines that ask for one, 27 Dec 2026)
		local was = v.apply
		v.label, v.tooltip = "Does the enemy have an Open Weakness?", "It has one while its Life is inside a marked part of its Life bar. It takes 20% more damage from you then. Revealed Weaknesses cover 45% of its Life in all."
		v.apply = function(val, modList, enemyModList)
			was(val, modList, enemyModList)
			modList:NewMod("Damage", "MORE", 20, "Open Weakness", { type = "Condition", var = "EnemyHasOpenWeakness" })
		end
	elseif v.var == "bannerValour" then v.ifSkill, v.label, v.tooltip = nil, "Your Valour:", "Each point gives 1% more Armour and Evasion. 40 is the most unless something changes it."
	end
end

-- Put each list after the last switch of the section it belongs to.
local function after(section, list)
	local at, inSection
	for i, v in ipairs(configSettings) do
		if v.section then inSection = (v.section == section) end
		if inSection and v.var then at = i end
	end
	if not at then at = #configSettings end
	for j, v in ipairs(list) do table.insert(configSettings, at + j, v) end
end
after("When In Combat", LoadModule("Modules/OurMaps", "config", { check = check, count = count }))      -- what lines of maps leave open
after("When In Combat", LoadModule("Modules/OurItems2", "config", { check = check, count = count }))
after("When In Combat", LoadModule("Modules/OurItems", "config", { check = check, count = count }))      -- what lines of items leave open
after("When In Combat", LoadModule("Modules/OurItemSkills", "config", { check = check, count = count, skillCount = skillCount, skillCheck = skillCheck }))      -- skills that fire by themselves
after("When In Combat", LoadModule("Modules/OurGemWords", "config", { check = check, count = count, skillCount = skillCount, skillCheck = skillCheck, settings = configSettings }))      -- what gems leave open
after("When In Combat", player)
after("For Effective DPS", enemy)
LoadModule("Modules/OurQuests", configSettings)      -- the campaign's quest rewards, at the end as the calculator had them

-- Passives, flasks and charms (27 Dec 2026), last of all: a setting that is there already is not added again
do
	local have = {}
	for _, v in ipairs(configSettings) do if v.var then have[v.var] = v end end
	local lent = { check = check, count = count, have = have }
	after("When In Combat", LoadModule("Modules/OurPassives", "config", lent))
	after("When In Combat", LoadModule("Modules/OurFlasks", "config", lent))
	if not have.conditionOurGuardUp then
		local o = check("conditionOurGuardUp", "Is your Guard up?", "OurGuardUp", "Guard takes the damage of Hits before your Life and Energy Shield do, until it is used up or its seconds are over. You have one Guard at a time, at most twice your maximum Life.")
		o.ourOffer = "OurGuardUp"
		after("When In Combat", { o })
	end
end

LoadModule("Modules/OurRest", "config", configSettings)      -- help that was not so (restwords.lua)

-- One setting asked in two of these files (a skill and a line of an item both spend Frenzy Charges) was set twice, and counted double: Buried Blade
-- 64.152 for 32.13, and Varashta's Blessing (27 Dec 2026). The first stays, and shows for what either of them is about (headless.lua)
do
	local function sets(v)
		local said = {}
		local list = { NewMod = function(_, name, kind, val) said[#said + 1] = tostring(name) .. "|" .. tostring(kind) .. "|" .. tostring(val) end }
		return pcall(v.apply, v.type == "check" or 3, list, list) and table.concat(said, "\n") or nil
	end
	local first = {}
	for i, v in ipairs(configSettings) do
		if v.var and v.apply and v.var:find("^%l+Our%u") then first[v.var] = first[v.var] or { }; table.insert(first[v.var], i) end
	end
	local gone = {}
	for _, at in pairs(first) do
		local v = configSettings[at[1]]
		for n = 2, #at do
			local w = configSettings[at[n]]
			local a, b = sets(v), sets(w)
			if v.type == w.type and a and a == b then
				v.ourAlso = v.ourAlso or {}
				table.insert(v.ourAlso, w)
				gone[#gone + 1] = at[n]
			end
		end
	end
	-- the calculator's own switches (1 Jan 2027) for two lines our words read with ours (rules.lua, "ours first"): they would move nothing
	for i, v in ipairs(configSettings) do if v.var == "multiplierSatiated" or v.var == "multiplierEnemyFrozenPast8s" then gone[#gone + 1] = i end end
	table.sort(gone, function(a, b) return a > b end)
	for _, i in ipairs(gone) do table.remove(configSettings, i) end
end
