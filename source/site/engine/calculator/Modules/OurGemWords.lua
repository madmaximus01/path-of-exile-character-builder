-- What the words of skill gems and supports say and nothing read (27 Dec 2026). tools/eng_patch.py copies this file to Modules/OurGemWords.lua;
-- loaded three times: "map" from Modules/Data.lua (which number each stat of a gem moves), "hooks" from Modules/CalcTriggers.lua (what depends on the
-- build's other skills) and "config" from config.lua (what only the player knows). A stat with an empty map is one that moves no number for the enemy
-- that is counted: why is said beside it, and the page no longer names it as not counted.
local mode, L = ...

if mode == "map" then
	local mod, flag, skills, map = L.mod, L.flag, L.skills, L.map
	local LESS_EARLY = { type = "Condition", var = "OurDestroyedEarly" }
	local function when(var) return { type = "Condition", var = var } end
	local function per(var, div, limit) return { type = "Multiplier", var = var, div = div, limit = limit } end
	-- on one part of one skill, or on all its parts
	local function on(id, stat, entry, part)
		for i, set in ipairs(skills[id] and skills[id].statSets or {}) do
			if not part or part == i then
				set.statMap = set.statMap or {}
				set.statMap[stat] = copyTable(entry)
			end
		end
	end
	local function same(list) for _, stat in ipairs(list) do map[stat] = map[stat] or {} end end
	-- Commands whose one use can hit more than once: as often as asked (OurCommandHits is what comes on top of the first)
	map.our_command_hits = { mod("DPS", "MORE", nil, 0, 0, { type = "Multiplier", var = "OurCommandHits", actor = "parent" }) }
	for _, id in ipairs({ "KnifeThrowSandDjinn", "FireRuneFireDjinn", "MassFusilladeFireDjinn", "TangmazuMadFlightMinion", "GreatHuntPackleaderMinion", "DeathStormSkeletonStormMageMinion" }) do
		for _, set in ipairs(skills[id].statSets) do set.constantStats = set.constantStats or { }; table.insert(set.constantStats, { "our_command_hits", 100 }) end
	end
	-- Explosive Demise: "Deals additional Fire damage equal to 8% of Minion's maximum Life", of the one that blows up. No more
	-- than that is in the text, so the 300% of the attack and the Arsonist's own 0.7 of a Minion's damage are taken out again (100 x 3 x 0.7)
	map["arsonist_destructive_link_%_of_life_as_fire_damage"] = { mod("FireMin", "BASE", nil, 0, 0, { type = "Multiplier", var = "OurDemiseLife", actor = "parent" }), mod("FireMax", "BASE", nil, 0, 0, { type = "Multiplier", var = "OurDemiseLife", actor = "parent" }), div = 210 }

	-- ------------------------------------------------------------------ what moves no number
	same({
		-- what a Minion takes, not you and not the enemy
		"bone_offering_damage_taken_+%_final", "bone_offering_damage_taken_+%_final_after_shield_loss", "bone_offering_after_shield_loss_buff_duration_ms", "power_charged_zombie_damage_taken_-%_final", "active_skill_minion_damage_taken_+%_final",
		"bunkerbuster_minion_damage_taken_+%", "flame_link_minions_take_damage_+%_final",
		-- how a state is reached that a setting asks for
		"active_skill_generates_mp_%_glory_per_chaos_hit", "ailment_bearer_required_stacks_to_use", "barrier_invocation_gain_1_energy_per_X_energy_shield_damage_taken_when_hit",
		"viper_bite_expected_ailment_threshold_%_poison_damage_to_create_serpent", "skill_buff_grants_base_darkness_regeneration_per_minute_if_have_crit_recently",
		"mana_remnants_spawn_remnant_on_crit_vs_elemental_ailment_enemy_every_X_ms", "locust_dash_self_hit_stun_multiplier_+%_final", "active_skill_minimum_physical_self_damage_to_take", "active_skill_maximum_physical_self_damage_to_take",
		"maximum_locust_stacks",
		-- the price of a Block: it takes from your Runic Ward and gives nothing
		"non_ward_damage_taken_from_blocked_hits_is_taken_to_ward_as_well",
		-- other enemies only
		"skill_enemies_affected_by_non_ailment_damage_over_time_life_regeneration_rate_+%", "dark_whispers_cry_share_%_damage", "skill_wrath_aura_shared_damage_+%_to_other_shocked_enemies_in_presence",
		"harbinger_of_madness_additional_damage_from_%_source_enemy_life",
		-- in the numbers already: tools/eng_words/itemskills.lua and settings of config.lua work with them
		"damage_+%_final_per_skill_socketed_into_minion_gem", "skill_used_by_sand_mimic_spell_damage_+%_final", "herald_of_ash_%_overkill_damage_as_fire_attack_damage", "skill_herald_bleeding_enemies_explode_for_%_blood_loss_as_unscalable_physical_damage",
		"skill_deal_X_chaos_damage_per_decay_consumed", "triggered_blood_moon_crystals_physical_damage_equal_to_x_permilliage_of_remaining_bleed_damage", "thunderfist_number_of_bolts_delays", "thunderfist_bolt_delay_ms",
		"warding_steel_maximum_stored_mitigated_physical_damage", "warding_steel_gains_%_of_damage_from_mitigated_physical_damage", "serpent_bearer_gains_venom_per_minute", "serpent_bearer_maximum_stored_poison_damage",
		"leech_bearer_maximum_stored_physical_damage", "briarpatch_stores_permyriad_of_physical_damage_dealt", "briarpatch_maximum_stored_physical_damage", "thorns_damage_modifiers_apply_to_spell_damage",
		"pustules_grow_as_though_taking_X_additional_poison_damage_per_minute_when_overgrown", "toxic_pustule_poison_damage_taken_for_max_damage_and_area_bonus", "toxic_pustule_duration_expires_1%_faster_per_x_poison_millidamage_taken",
	})

	-- ------------------------------------------------------------------ skill gems
	for _, stat in ipairs({ "hazard_damage_+%_final_for_first_500_ms_when_not_killed_by_self", "ice_crystals_damage_+%_final_for_first_500_ms_when_not_killed_by_self",
		"shield_wall_damage_+%_final_for_first_500_ms_when_not_killed_by_self" }) do map[stat] = { mod("Damage", "MORE", nil, 0, 0, LESS_EARLY) } end
	-- Blade Vortex, Maligaro's Extraction: what the blades are made of
	for id, part in pairs({ BladeVortexPlayer = 3, MaligarosPerfectionPlayer = 2 }) do
		for stat, entry in pairs({
			["blade_vortex_electified_blades_gain_damage_%_as_lightning"] = { mod("SkillDamageGainAsLightning", "BASE", nil, 0, 0, when("OurBladesElectric")) },
			["blade_vortex_spectral_blades_gain_damage_%_as_chaos"] = { mod("SkillDamageGainAsChaos", "BASE", nil, 0, 0, when("OurBladesSpectral")) },
			["blade_vortex_poisoned_blades_have_poison_effect_+%_final"] = { mod("AilmentMagnitude", "MORE", nil, 0, KeywordFlag.Poison, when("OurBladesPoison")), { mod("PoisonChance", "BASE", nil, 0, 0, when("OurBladesPoison")), value = 100 } },
			["blade_vortex_damage_+%_final_per_additional_impale_extracted"] = { mod("Damage", "MORE", nil, 0, 0, per("OurImpalesABlade")) },
		}) do
			on(id, stat, {})
			on(id, stat, entry, part)
		end
	end
	-- Blade Plunge: the blades explode when you stop channelling
	on("BladePlungePlayer", "plunging_blade_damage_+%_final_at_max_charge", { mod("Damage", "MORE", nil, 0, 0, when("OurBladesPrimed")) })
	on("BladePlungePlayer", "plunging_blade_physical_damage_%_to_convert_to_lightning_when_blade_is_charged", { mod("SkillPhysicalDamageConvertToLightning", "BASE", nil, 0, 0, when("OurBladesCharged")) })
	map["crushing_fear_damage_+%_final_per_power_of_culled_enemy"] = { mod("Damage", "MORE", nil, 0, 0, per("OurCulledPower")) }
	map["active_skill_damage_+%_final_while_dual_wielding_when_ambushing"] = { mod("Damage", "MORE", nil, 0, 0, when("Ambushing")), { mod("DPS", "MORE", nil, 0, 0, when("Ambushing")), value = 100 } }
	map["wyvern_devour_empowered_flame_breath_base_all_damage_%_to_gain_as_lightning"] = { mod("SkillDamageGainAsLightning", "BASE", nil, 0, 0, when("OurDevoured")) }
	map["graven_stakes_explosion_hit_damage_+%_final_per_impale_on_attached_target"] = { mod("Damage", "MORE", nil, ModFlag.Hit, 0, per("OurStakeImpales", 1, 20)) }
	map["damage_+%_final_per_5%_heavy_stun_threshold_buildup"] = { mod("Damage", "MORE", nil, 0, 0, per("OurOwnStun", 5, 20)) }
	map["new_shock_nova_distance_based_damage_+%_final"] = { mod("Damage", "MORE", nil, 0, 0, per("OurNovaReach", 1, 100)), div = 100 }
	map["permafrost_shard_damage_+%_final_after_1_second"] = { mod("Damage", "MORE", nil, 0, 0, per("OurHazardSeconds", 1, 2)), div = 2 }
	map["locust_dash_damage_+%_final_per_stack"] = { mod("Damage", "MORE", nil, 0, 0, per("OurSwarmAdvance", 1, 50)) }
	map["twister_gain_%_elemental_damage_of_corresponding_type"] = { mod("SkillDamageGainAsCold", "BASE", nil, 0, 0, when("TwisterCold")), mod("SkillDamageGainAsFire", "BASE", nil, 0, 0, when("TwisterFire")),
		mod("SkillDamageGainAsLightning", "BASE", nil, 0, 0, when("TwisterLightning")) }
	map["shattering_spite_life_leech_%_with_10_lances"] = { mod("PhysicalDamageLifeLeech", "BASE", nil, ModFlag.Attack, 0, { type = "MultiplierThreshold", var = "OurBloodstoneLances", threshold = 10 }) }
	map["armour_break_for_%_of_ignite_damage_over_ignite_duration"] = { flag("Condition:CanArmourBreak") }
	map["life_leech_also_recovers_based_on_elemental_damage_types"] = { flag("LifeLeechBasedOnElementalDamage") }
	map["rune_ward_block_%_damage_taken"] = { mod("BlockEffect", "BASE", nil, 0, 0, { type = "GlobalEffect", effectType = "Buff", effectName = "Runic Reprieve" }, when("Blocking")) }
	map["stone_ward_maximum_stored_mitigated_physical_damage"] = { mod("GuardAbsorbLimit", "MAX", nil, 0, 0, { type = "GlobalEffect", effectType = "Buff", effectName = "Stone Ward" }, when("OurStoneGuard")),
		{ mod("GuardAbsorbRate", "BASE", nil, 0, 0, { type = "GlobalEffect", effectType = "Buff", effectName = "Stone Ward" }, when("OurStoneGuard")), value = 100 } }
	-- Candlemaker's Incinerate: as Incinerate
	local was, now = skills.IncineratePlayer, skills.CandlemakersIncineratePlayer
	if was and now then
		-- (the engine counts Stages under the skill's own name)
		local name = "Multiplier:Candlemaker'sIncinerateStage"
		now.preDamageFunc = function(activeSkill) activeSkill.skillData.channelTimeMultiplier = activeSkill.skillModList:Sum("BASE", activeSkill.skillCfg, name) end
		for stat, entry in pairs(was.statSets[1].statMap) do on("CandlemakersIncineratePlayer", stat, entry) end
		on("CandlemakersIncineratePlayer", "incinerate_maximum_stages", { mod("Multiplier:Candlemaker'sIncinerateMaxStages", "BASE", nil) })
		on("CandlemakersIncineratePlayer", "incinerate_damage_+%_final_per_stage", { mod("Damage", "MORE", nil, 0, 0, { type = "Multiplier", var = "Candlemaker'sIncinerateStage" }) })
	end
	-- worked out in "hooks" below
	-- (no number: what it can link to, and how the Unbound state is come by: the setting asks whether you are Unbound)
	same({ "link_skills_can_target_minions", "display_max_ailment_bearer_charges", "display_ailment_bearer_charge_interval", "ailment_bearer_required_stacks_to_use" })
	same({ "damage_+%_final_from_lich_apparition_cloned_skill", "skeletal_chains_aoe_%_health_dealt_as_physical_damage", "skeletal_chains_aoe_%_health_dealt_as_chaos_damage", "bunkerbuster_minion_permillage_max_life_as_fire_damage",
		"spellflux_spell_damage_+%_final_if_matching_flux_cast", "spellflux_frequency_+%_final_per_socketed_valid_spell", "tornado_shot_projectile_damage_+%_final", "blood_boil_%_health_as_corrupted_blood",
		"blood_boil_phys_damage_per_minute_%_corrupted_blood", "inflict_%_of_damage_as_corrupted_blood_on_hit", "skill_grants_%_of_physical_hit_damage_you_deal_causes_additional_blood_loss",
		"apply_ruptured_bleeding_as_%_of_physical_damage_dealt", "flame_link_added_fire_attack_damage_from_life_%", "flame_link_minimum_fire_attack_damage", "flame_link_maximum_fire_attack_damage",
		"living_bomb_damage_threshold_%_of_ailment_threshold", "time_rip_damage_share_%", "skill_main_hand_total_attack_fire_damage_permyriad_to_add_as_unscalable_damage_to_oil_ground_ignite",
		"attack_speed_+%_applies_to_critical_bonus", "ancestral_cry_non_skill_physical_to_fire_convert_%", "active_skill_consume_wind_blade_with_magnitude_+%_final_on_hit", "infernal_familiar_minion_burns_for_%_max_life",
		"skill_riptide_explosion_damage_+%_final_per_target_monster_power", "active_skill_base_elemental_damage_to_deal_per_minute", "triskelion_cascade_next_skill_damage_+%_final",
		"poison_vine_arrow_vine_stored_poison_damage_+%_final", "dynamic_minion_skills_used_in_8_seconds_damage_+%_final", "sword_dash_%_consumed_blood_loss_to_deal_as_life_loss", "blood_hunt_explosion_%_blood_loss_to_deal_as_life_loss" })

	-- ------------------------------------------------------------------ the Quality of skill gems (27 Dec 2026). What moves no number has its reason in
	-- data/skill_expectations.json "quality"
	-- "10% chance to Echo": the same place once more after a delay (keyword help)
	map["base_spell_%_chance_to_echo"] = { mod("DPS", "MORE", nil) }
	-- "If there is a Shocked enemy in the target area, additional lightning bolts are distributed among the targets hit": one enemy gets them all
	map["lightning_conduit_x_additional_strikes_if_consumed_a_shock"] = { mod("DPS", "MORE", nil, 0, 0, { type = "ActorCondition", actor = "enemy", var = "Shocked" }), mult = 100 }
	-- a Trap that rearms (on the throw it is read as a Hazard's, tools/eng_patch.py)
	map["trap_rearm_surpassing_%_chance"] = { mod("TrapRearmChance", "BASE", nil) }
	on("ElectrocutionTrapThrowPlayer", "trap_rearm_surpassing_%_chance", { mod("HazardRearmChance", "BASE", nil) })
	-- Siege of Time "deals 100% more damage" when it spends 30 Time-Infused Sand
	map["damage_+%_final_if_this_skill_consumed_time_infused_sand"] = { mod("Damage", "MORE", nil, 0, 0, when("OurTimeSand")) }
	-- Grim Bargain (the Darkness an Ambush spends is asked, and leaves you below the maximum)
	local bargain = { type = "GlobalEffect", effectType = "Buff", effectName = "Grim Bargain" }
	map["skill_buff_grants_skills_count_as_consuming_darkness_amount_+%"] = { mod("Multiplier:OurDarkness", "BASE", nil, 0, 0, bargain, { type = "Multiplier", var = "OurDarknessHeld", limitVar = "OurDarknessMax" }), div = 100 }
	map["skill_buff_grants_critical_strike_chance_+%_while_not_at_maximum_darkness"] = { mod("CritChance", "INC", nil, 0, 0, bargain, { type = "MultiplierThreshold", var = "OurDarknessHeld", threshold = 1 }) }
	map["skill_buff_grants_enemy_immobilisation_buildup_+%"] = { mod("ImmobilisationBuildup", "INC", nil, 0, 0, { type = "GlobalEffect", effectType = "Curse" }) }
	map["gem_quality_ancestral_cry_global_fire_damage_granted_+%_final"] = { mod("FireDamage", "MORE", nil, 0, 0, { type = "GlobalEffect", effectType = "Buff", effectName = "Ancestral Cry" }, when("OurKaom")) }
	map["arctic_armour_armour_granted_+%_per_stage"] = { mod("Armour", "INC", nil, 0, 0, { type = "GlobalEffect", effectType = "Buff", effectName = "Arctic Armour" }, per("OurIceStages", 1, 5)) }
	for _, id in ipairs({ "EntanglePlayer", "EarthrendPlayer" }) do
		on(id, "skill_additional_fissure_chance_%", { })
		on(id, "skill_additional_fissure_chance_%", { mod("OurExtraFissures", "BASE", nil), div = 100 }, 1)
	end
	on("DisengagePlayer", "disengage_%_chance_for_additional_shockwave", { })
	on("DisengagePlayer", "disengage_%_chance_for_additional_shockwave", { mod("DPS", "MORE", nil) }, 2)
	map["damage_+%_if_consumed_frenzy_charge_recently"] = { mod("Damage", "INC", nil, 0, 0, { type = "GlobalEffect", effectType = "Buff", effectName = "Blood Rage" }, when("OurFrenzyConsumed")) }
	-- Drenched is 50% more chance to Shock and 25% more Freeze buildup, and with "20% more Drenched Magnitudes" 60% and 30%
	local drenched = { { type = "GlobalEffect", effectType = "Buff", effectName = "Drenched" }, when("OurDrenched") }
	map["base_inflicts_drenched"] = { { mod("EnemyShockChance", "MORE", nil, 0, 0, unpack(drenched)), value = 50 }, { mod("EnemyFreezeBuildup", "MORE", nil, 0, 0, unpack(drenched)), value = 25 } }
	drenched = { { type = "GlobalEffect", effectType = "Buff", effectName = "Drenched Magnitude" }, when("OurDrenched") }      -- (of two with one name only the higher counts)
	map["active_skill_drenched_magnitude_+%_final"] = { { mod("EnemyShockChance", "MORE", nil, 0, 0, unpack(drenched)), div = 3 }, { mod("EnemyFreezeBuildup", "MORE", nil, 0, 0, unpack(drenched)), div = 5 } }
	map["active_skill_base_all_damage_%_to_gain_as_chaos_vs_engulfed_enemies"] = { mod("SkillDamageGainAsChaos", "BASE", nil, 0, 0, when("OurEngulfed")) }
	map["active_skill_damage_+%_final_against_enemies_on_full_life"] = { mod("Damage", "MORE", nil, ModFlag.Hit, 0, { type = "ActorCondition", actor = "enemy", var = "FullLife" }) }
	map["active_skill_projectile_damage_+%_final_for_each_remaining_chain"] = { mod("Damage", "MORE", nil, bit.bor(ModFlag.Hit, ModFlag.Projectile), 0, { type = "PerStat", stat = "ChainRemaining" }) }
	map["skill_damage_+%_final_per_chain_from_skill_specific_stat"] = { mod("Damage", "MORE", nil, 0, 0, { type = "PerStat", stat = "Chain" }) }
	same({ "totems_attack_speed_+%_per_active_totem" })      -- (worked out in "hooks": it is for what the Totems use, not for placing them)
	map["machinations_damage_+%_final"] = { mod("Damage", "MORE", nil, 0, 0, { type = "GlobalEffect", effectType = "Buff", effectName = "Detonate" }, { type = "SkillType", skillType = SkillType.Trapped }, when("OurTrapsDetonated")) }
	map["machinations_area_of_effect_+%_final"] = { mod("AreaOfEffect", "MORE", nil, 0, 0, { type = "GlobalEffect", effectType = "Buff", effectName = "Detonate" }, { type = "SkillType", skillType = SkillType.Trapped }, when("OurTrapsDetonated")) }
	-- Seismic Cry "Empowers subsequent Slams to perform an additional Aftershock"
	local seismic = { { type = "GlobalEffect", effectType = "Buff", effectName = "Seismic Cry" }, { type = "SkillType", skillType = SkillType.Slam }, when("OurSeismic") }
	map["seismic_cry_slam_skill_additional_aftershocks"] = { mod("AftershockChance", "BASE", nil, 0, 0, unpack(seismic)), mult = 100 }
	map["seismic_cry_slam_skill_aftershock_damage_+%_final"] = { mod("OurAftershockDamage", "MORE", nil, 0, 0, unpack(seismic)) }
	-- Molten Forge: "Gains 50% of Physical Damage as Extra Fire Damage while the Anvil is Ignited"
	map["anvil_physical_damage_%_as_fire_if_ignited"] = { mod("PhysicalDamageGainAsFire", "BASE", nil, 0, 0, when("OurAnvilIgnited")) }

	-- ------------------------------------------------------------------ supports
	same({
		-- the enemy that is counted feels nothing of it, or a setting asks for the state it leads to
		"spell_daze_on_critical_hit_dealing_physical_damage", "support_shocking_leap_shocked_ground_duration_ms", "support_shocking_leap_create_shocked_ground_on_leap", "base_debuff_slow_magnitude_+%",
		-- the Ignite is counted as burning all the time
		"refresh_ignite_duration_on_critical_strike_chance_%",
		-- a store of uses lets you use it twice in a row, not more often in the long run. The slower Cooldown is counted
		"support_double_number_of_cooldown_uses",
		-- how many Charges and how much Rage you have is asked
		"charge_skip_consume_chance_%", "lose_%_of_maximum_rage_on_dealing_critical_strike",
		-- worked out in "hooks" below
		"support_bursting_plague_store_%_poison_applied_magnitude_towards_burst", "support_bursting_plague_max_value_%_of_max_life", "support_frostfire_ignite_effect_+%_final_per_freeze_consumption", "totem_skill_skill_speed_+%_per_second_of_totem_current_lifetime_up_to_cap",
		"consume_freeze_on_hit_to_inflict_corrupted_blood_%_damage_dealt", "hits_cannot_consume_corrupted_blood", "skill_additional_projectiles_per_seal_broken", "skill_used_by_fractured_mimic_spell_damage_+%_final",
		"spell_skill_%_chance_to_fire_8_additional_projectiles_in_nova", "spell_skill_%_chance_to_fire_8_additional_projectiles_in_nova_per_wildshard_stack", "cascadeable_offering_support_offering_casted_spell_damage_+%_final",
		"support_spectral_arrows_damage_+%_final_with_spectral_projectiles", "number_of_dual_cascade_aftershocks", "base_number_of_additional_traps_to_attempt_to_throw", "repeat_last_step_of_combo_attack",
		"allies_in_font_of_blood_radius_leech_%_of_my_physical_damage_as_life", "allies_in_font_of_mana_radius_leech_%_of_my_physical_damage_as_mana", "skill_echoes_per_seal_broken", "support_randomise_lower_damage_+%_final",
	})
	-- "Attack Damage: 58% of base": these use your weapon, and nothing told the calculator so
	for _, id in ipairs({ "TriggeredShockingRiftAttackPlayer", "TriggeredDeadlyCurrentAttackPlayer", "TriggeredExplosiveGrowthAttackPlayer", "TriggeredExplosiveGrowthAttackPlayerTwo" }) do
		skills[id].skillTypes[SkillType.NonWeaponAttack] = nil
		for _, set in ipairs(skills[id].statSets) do set.baseFlags.nonWeaponAttack, set.baseFlags.attack = nil, true end
	end
	map["base_number_of_additional_fissures"] = { mod("OurExtraFissures", "BASE", nil) }
	-- (between 40% less and 60% more: 10% more on average)
	map["support_randomise_higher_damage_+%_final"] = { { mod("TriggeredSkillMod", "LIST", { mod = mod("Damage", "MORE", nil) }), value = 10 } }
	map["lightning_damage_roll_always_min_or_max"] = { flag("OurEndsOnlyLightning") }
	map["loyalty_%_of_redirected_damage_recouped_as_life_for_owner"] = { mod("LifeRecoup", "BASE", nil, 0, 0, { type = "GlobalEffect", effectType = "Buff", effectName = "Romira's Requital" }), div = 10 }
	map["restore_%_life_on_skill_use_per_1000_ms_cooldown"] = { mod("LifeRegenPercent", "BASE", nil, 0, 0, { type = "GlobalEffect", effectType = "Buff", effectName = "Second Wind" }, when("OurUsedWhenReady")) }
	map["can_only_damage_low_life_enemies"] = { { mod("Damage", "MORE", nil, 0, 0, { type = "ActorCondition", actor = "enemy", var = "LowLife", neg = true }), value = -100 } }
	map["freeze_applies_%_physical_damage_taken_as_armour_break"] = { flag("Condition:CanArmourBreak", { type = "GlobalEffect", effectType = "Buff", effectName = "ArmourBreak" }) }
	map["armour_break_for_%_of_poison_damage_over_poison_duration"] = map["freeze_applies_%_physical_damage_taken_as_armour_break"]
	map["ice_crystal_explosion_impales_X_times_on_hit"] = { mod("OurImpales", "BASE", nil) }
	map["ice_crystal_explosion_cold_damage_can_impale"] = { flag("OurColdImpales") }
	map["support_hit_damage_stun_multiplier_+%_final_from_current_poise"] = { { mod("EnemyHeavyStunBuildup", "MORE", nil, 0, 0, per("OurOwnStun", 1, 100)), value = 1 } }
	map["allies_in_font_of_anger_radius_non_skill_base_all_damage_%_to_gain_as_fire_with_attacks"] = { mod("DamageGainAsFire", "BASE", nil, ModFlag.Attack, 0, { type = "GlobalEffect", effectType = "Buff", effectName = "Anger Font", allowTotemBuff = true }, when("OurInFont")) }
	for _, k in ipairs({ "Min", "Max" }) do
		local n = k == "Min" and "minimum" or "maximum"
		map["support_fiery_demise_buff_grant_" .. n .. "_added_fire_damage"] = { mod("Fire" .. k, "BASE", nil, ModFlag.Attack, 0, { type = "GlobalEffect", effectType = "Buff", effectName = "Combustion" }, when("OurBurningKill")) }
		map["freezefork_" .. n .. "_added_cold_damage_if_forked_from_frozen_enemy"] = { mod("Cold" .. k, "BASE", nil, 0, 0, when("OurAfterFork")) }
	end
	map["support_crystalshatter_buff_damage_%_gained_as_extra_cold_per_2000_crystal_life"] = { mod("SkillDamageGainAsCold", "BASE", nil, 0, 0, per("OurCrystalLife", 2000)) }
	map["support_last_gasp_attack_and_cast_speed_+%_while_undying"] = { mod("MinionModifier", "LIST", { mod = mod("Speed", "INC", nil) }, 0, 0, when("OurLastGasp")) }
	map["support_last_gasp_minion_soul_eater_while_undying"] = { { mod("MinionModifier", "LIST", { mod = mod("Speed", "INC", nil, 0, 0, { type = "Multiplier", var = "OurMinionSouls", limit = 50, actor = "parent" }) }, 0, 0, when("OurLastGasp")), value = 1 } }
	-- Three supports the calculator has no gem for (itemskills.lua "gems" makes them). Break Endurance is there under an old name
	local function support(id, from, name, words, needs, stats, cost)
		local s = copyTable(skills[from])
		s.name, s.description, s.requireSkillTypes, s.addSkillTypes, s.gemFamily = name, words, needs, { }, { (name:gsub(" ", "")) }
		s.levels[1].manaMultiplier = cost
		s.statSets[1].label, s.statSets[1].constantStats = name, stats
		skills[id] = s
	end
	skills.SupportArmourBreakPlayer.name, skills.SupportArmourBreakPlayer.statSets[1].label = "Break Endurance", "Break Endurance"
	support("SupportToxicResiduePlayer", "SupportArmourBreakPlayer", "Toxic Residue", "Supports Skills that create Poisonous gas clouds, causing them to apply a Poison coating to Projectiles fired by you or your Allies that pass through the cloud. Coated Projectiles Poison on Hit.",
		{ SkillType.CreatesGasCloud }, { { "support_toxic_residue_poison_effect_+%_final", 15 } }, 20)
	support("SupportScatteredFragmentsPlayer", "SupportArmourBreakPlayer", "Scattered Fragments", "Supports Skills which create Fragments, causing those Fragments to be ejected with highly variable angle and speed to spread over a wider area.",
		{ SkillType.Fragment }, { { "our_scattered_fragments_projectile_speed_+%_final", 30 } })
	map["our_scattered_fragments_projectile_speed_+%_final"] = { mod("ProjectileSpeed", "MORE", nil) }
	local coat = { type = "GlobalEffect", effectType = "Buff", effectName = "Toxic Residue" }
	map["support_toxic_residue_poison_effect_+%_final"] = { mod("OurCoating", "BASE", nil, 0, 0, coat, when("OurCoated")),
		{ mod("PoisonChance", "BASE", nil, ModFlag.Projectile, 0, coat, when("OurCoated")), value = 100 } }
	return
end

if mode == "hooks" then
	local min, max, floor, ceil, huge = math.min, math.max, math.floor, math.ceil, math.huge
	local before, looks, factors, after = {}, {}, {}, {}
	local paces = {}
	local T = SkillType

	-- a number put on the skill for this one calculation
	local function put(s, name, kind, value, source, ...) s.skillModList:ReplaceMod(name, kind, value, source, ...) end
	local function counted(o) return o.socketGroup and o.socketGroup.enabled ~= false and (not o.socketGroup.source or o.socketGroup.includeInFullDPS) end
	local function find(env, id) for _, o in ipairs(env.player.activeSkillList) do if o.activeEffect.grantedEffect.id == id and not L.flags(env, o).disable then return o end end end
	-- "Your next Spell", "your Spells": which one of them, when Full DPS has several: the first that fits
	local function first(env, s, fits)
		for _, o in ipairs(env.player.activeSkillList) do
			if o.socketGroup and o.socketGroup.includeInFullDPS and fits(o) and not L.flags(env, o).disable then return o == s or o.socketGroup == s.socketGroup and o.activeEffect.grantedEffect == s.activeEffect.grantedEffect end
		end
		return fits(s)      -- (none counts in Full DPS: the one that is looked at)
	end
	-- the damage a Minion of the build has as Life
	local function minionLife(X)
		local life = X.asked("VictimLife")
		if life > 0 then return life end
		for _, o in ipairs(X.env.player.activeSkillList) do
			if o ~= X.s and o.minion and not L.flags(X.env, o).disable then
				local d = L.data(X.env, o)
				local m = d and d.Env.minion
				life = max(life, m and m.output.Life or 0)
			end
		end
		return life
	end
	local function taken(env, k, dot)
		local enemy = env.enemyDB
		if not env.mode_effective then return 1 end
		local resist = k == "Physical" and max(0, enemy:Sum("BASE", nil, "PhysicalDamageReduction")) or k ~= "Physical" and enemy:Override(nil, k .. "Resist") or k ~= "Physical" and enemy:Sum("BASE", nil, k .. "Resist", k ~= "Chaos" and "ElementalResist" or nil) or 0
		local inc, more = 0, 1
		for _, n in ipairs({ "DamageTaken", k .. "DamageTaken", dot and "DamageTakenOverTime" or nil }) do inc, more = inc + enemy:Sum("INC", nil, n), more * enemy:More(nil, n) end
		return max((1 - min(resist, 75) / 100) * (1 + inc / 100) * more, 0)
	end

	-- ------------------------------------------------------------------ before a skill is worked out
	-- "Sacrifices 20% of a damageable Minion's maximum life to deal that much Physical damage"
	before.AbyssalPactPlayer = function(X)
		local n = minionLife(X) * X.stat("skeletal_chains_aoe_%_health_dealt_as_physical_damage") / 100
		for _, k in ipairs({ "PhysicalMin", "PhysicalMax" }) do put(X.s, k, "BASE", n, "Abyssal Pact") end
	end
	before.BunkerbusterPlayer = function(X)
		local n = minionLife(X) * X.stat("bunkerbuster_minion_permillage_max_life_as_fire_damage") / 1000
		for _, k in ipairs({ "FireMin", "FireMax" }) do put(X.s, k, "BASE", n, "Bunkerbuster") end
	end
	-- "Increases to Attack Speed apply to Critical Damage Bonus" (the perfect dash)
	before.PerfectDrawPlayer = function(X)
		if X.part() == 2 then put(X.s, "CritMultiplier", "INC", X.s.skillModList:Sum("INC", X.s.skillCfg, "Speed"), "Perfect Draw") end
	end
	-- "Failing to Perfectly Time this skill causes it to go on cooldown", and every draw is counted as timed
	local timed = before.PerfectDrawPlayer
	before.PerfectDrawPlayer = function(X)
		timed(X)
		if X.part() == 2 then X.s.skillData.cooldown = nil end
	end
	-- its Quality is written on the skill that stores the Venom
	before.SerpentBearerNovaPlayer = function(X)
		local w = X.with("SerpentBearerPlayer")
		if w then put(X.s, "AilmentMagnitude", "MORE", X.stat("active_skill_poison_effect_+%_final", w), "Serpent Bearer", 0, KeywordFlag.Poison) end
	end
	before.TasaliosChargePlayer = function(X)
		if X.part() == 3 then put(X.s, "Damage", "MORE", X.power * X.stat("skill_riptide_explosion_damage_+%_final_per_target_monster_power", nil, 3), "Tasalio's Charge") end
	end
	-- Tornado: the Elemental Ground Surfaces it has absorbed
	before.TornadoPlayer = function(X)
		for _, k in ipairs({ "Fire", "Cold", "Lightning" }) do
			if X.on("Tornado" .. k) then X.s.skillData[k .. "Dot"] = X.stat("active_skill_base_elemental_damage_to_deal_per_minute") / 60 end
		end
	end
	-- Overgrown Pustules "count as taking N additional Poison damage per second": t seconds until they burst, 1% faster for each p of damage taken
	local function grow(X, whole, faster, most, last)
		if not X.on("Overgrown") or X.env.modDB:Sum("BASE", nil, "Multiplier:PustuleGrowth") > 0 then return end
		local p, d = X.stat("pustules_grow_as_though_taking_X_additional_poison_damage_per_minute_when_overgrown") / 60, X.stat(faster) / 1000
		if p <= 0 or d <= 0 then return end
		local a = p / (200 * d)
		local t = (math.sqrt(1 + 4 * a * last) - 1) / (2 * a)
		put(X.s, "Damage", "MORE", X.stat(whole) * min(1, p * t / most(X)), "Overgrown")
	end
	local function pustules(X) grow(X, "toxic_pustule_max_burst_damage_+%_final_from_stored_poison", "toxic_pustule_duration_expires_1%_faster_per_x_poison_millidamage_taken",
		function() return X.stat("toxic_pustule_poison_damage_taken_for_max_damage_and_area_bonus") end, X.stat("base_skill_detonation_time") / 1000) end
	for _, id in ipairs({ "ToxicGrowthPlayer", "TriggeredToxicPustuleOnPoisonPlayer", "TriggeredPoisonSporesPustulePlayer" }) do before[id] = pustules end
	-- Rending Dash, Siege of Sands: "Hits immediately activate Wind Blades on targets, as though they stored N% more damage". Each stores 20% of the
	-- Physical damage of the Hit that left it
	for _, id in ipairs({ "RendingDashPlayer", "UniqueRendingDashPlayer", "SiegeOfSandsPlayer", "CloneSiegeOfSandsDashPlayer", "CloneSiegeOfTimeDashPlayer" }) do
		looks[id] = true
		before[id] = function(X)
			local blades = min(X.asked("BladesThere"), 10)
			if blades <= 0 then return end
			local hit, any = 0, 0      -- (the Skill that leaves them; if none here does by itself, the hardest of your other Attacks)
			for _, o in ipairs(X.env.player.activeSkillList) do
				if o ~= X.s and counted(o) and o.skillTypes[T.Attack] and o.activeEffect.grantedEffect.id ~= id and L.isHit(X.env, o, nil, nil, true) then
					local d = L.data(X.env, o)
					local out = d and d.Env.player.output
					local n = out and (out.MainHand and out.MainHand.PhysicalStoredCombinedAvg or out.PhysicalStoredCombinedAvg) or 0
					if o.skillTypes[T.AppliesWindBlades] then hit = max(hit, n) else any = max(any, n) end
				end
			end
			if hit == 0 then hit = any end
			X.s.ourFlat = { "Physical", blades * hit * 0.2 * (1 + X.stat("active_skill_consume_wind_blade_with_magnitude_+%_final_on_hit") / 100) }
		end
	end
	-- "Attacks used by Totems have 6% increased Attack Speed per Summoned Totem"
	before.AncestralWarriorTotemPlayer = function(X, _, totem)
		if totem then put(X.s, "Speed", "INC", X.stat("totems_attack_speed_+%_per_active_totem", totem) * (X.out.TotemsSummoned or 0), "Summoned Totems", ModFlag.Attack) end
	end
	for _, id in ipairs({ "AbyssalPactPlayer", "BunkerbusterPlayer", "LivingBombPlayer" }) do looks[id] = true end

	-- ------------------------------------------------------------------ how much more often, or how much more at once, a skill hits. s: the skill, out: its numbers
	local function damaging(o) return o.skillTypes[T.Spell] and (o.skillTypes[T.Damage] or o.skillTypes[T.Hit] or o.skillTypes[T.DamageOverTime]) and not o.minion end
	local function mine(o) return damaging(o) and not o.skillTypes[T.Triggered] and not o.triggeredBy and not o.skillTypes[T.Channel] and not (o.skillData.cooldown or o.activeEffect.grantedEffect.levels[1] and o.activeEffect.grantedEffect.levels[1].cooldown) end
	-- Abyssal Apparition: one Power Charge, the same Spell once more with half the damage
	local function copied(o) return mine(o) and o.skillTypes[T.Hit] and not (o.socketGroup and o.socketGroup.source) and not o.skillTypes[T.SkillConsumesPowerChargesOnUse] end
	factors.TriggeredAbyssalApparitionPlayer = function(X, s, out, a)
		local spent = X.asked("PowerChargesSpent")
		if spent <= 0 or (out.Speed or 0) <= 0 or not copied(s) or not first(X.env, s, copied) then return end
		return 1 + min(spent / out.Speed, 1) * (1 + X.stat("damage_+%_final_from_lich_apparition_cloned_skill", a) / 100)
	end
	-- Align Fate: a visage every 9.15 seconds, sooner for each Spell it could cast, casts one of them; and your own cast that matches deals 30% more
	local function visages(o) return mine(o) and not o.skillTypes[T.Buff] end
	factors.AlignFatePlayer = function(X, s, out, a)
		if not visages(s) or (out.Speed or 0) <= 0 then return end
		local seen, n = {}, 0
		for _, o in ipairs(X.env.player.activeSkillList) do
			local ge = o.activeEffect.grantedEffect
			if visages(o) and not seen[ge] and not (o.socketGroup and o.socketGroup.source) and not L.flags(X.env, o).disable then seen[ge], n = true, n + 1 end
		end
		if not seen[s.activeEffect.grantedEffect] then return end
		local every = X.stat("base_cooldown_modifiable_repeat_interval_ms", a) / 1000 / calcLib.mod(a.skillModList or a.baseSkillModList, a.skillCfg, "CooldownRecovery") / (1 + n * X.stat("spellflux_frequency_+%_final_per_socketed_valid_spell", a) / 100) / (1 + X.stat("spellflux_frequency_+%_final", a) / 100)
		return 1 + (1 + (X.on("FateAligned") and X.stat("spellflux_spell_damage_+%_final_if_matching_flux_cast", a) / 100 or 0)) / (n * every * out.Speed)
	end
	-- Triskelion Cascade: your next Cascadable Spell in six areas around you and one on you
	local function cascades(o) return damaging(o) and o.skillTypes[T.Cascadable] and not o.skillTypes[T.Triggered] and not o.triggeredBy end
	factors.TriskelionCascadePlayer = function(X, s, out, a)
		local areas = min(X.asked("TriskelionAreas"), 7)
		if areas <= 0 or (out.Speed or 0) <= 0 or not cascades(s) or not first(X.env, s, cascades) then return end
		local every = (1 + X.stat("triskelion_cascade_cooldown_%_of_cast_time", a) / 100 / out.Speed) / calcLib.mod(a.skillModList or a.baseSkillModList, a.skillCfg, "CooldownRecovery")
		return 1 + (areas * (1 + X.stat("triskelion_cascade_next_skill_damage_+%_final", a) / 100) - 1) / max(1, every * out.Speed)
	end
	-- Tornado Shot, Blazing Vortex: copies of the Projectiles you fire into it
	local function flies(o) return o.skillTypes[T.Attack] and o.skillTypes[T.Projectile] and o.skillTypes[T.Hit] and not o.skillTypes[T.Triggered] and not o.skillTypes[T.Grenade] and not o.skillTypes[T.Rain] and not o.minion end
	for id, name in pairs({ TornadoShotPlayer = "TornadoCopies", BlazingVortexPlayer = "VortexCopies" }) do
		factors[id] = function(X, s, out, a)
			local copies = X.asked(name)
			local speed = out.HitSpeed or out.Speed or 0
			if copies <= 0 or speed <= 0 or not flies(s) or not first(X.env, s, flies) then return end
			return 1 + copies / speed * (1 + X.stat("tornado_shot_projectile_damage_+%_final", a, 2) / 100)
		end
	end

	-- ------------------------------------------------------------------ once a skill is worked out
	-- Living Bomb: one seed at a time, and it explodes when the enemy has taken 200% of its Ailment Threshold, within its 15 seconds
	before.LivingBombPlayer = function(X)
		local s, deals = X.s, 0
		for _, o in ipairs(X.env.player.activeSkillList) do
			if o ~= s and counted(o) and not o.minion and not L.flags(X.env, o).disable and o.activeEffect.grantedEffect.id ~= "LivingBombPlayer" then
				local d = L.data(X.env, o)
				local out = d and d.Env.player.output
				deals = max(deals, out and (out.CombinedDPS or out.TotalDPS) or 0)
			end
		end
		local needs = data.monsterAilmentThresholdTable[X.env.enemyLevel] * calcLib.mod(X.env.enemyDB, nil, "EnemyAilmentThreshold") * X.stat("living_bomb_damage_threshold_%_of_ailment_threshold") / 100
		local limit = X.stat("living_bomb_base_number_of_bombs_allowed") + s.skillModList:Sum("BASE", s.skillCfg, "SkillLimit")
		s.ourMost = deals > 0 and (needs / deals > X.lasts() and 0 or limit * deals / needs) or nil      -- (nothing else deals damage: as often as it is cast)
	end
	-- Vine Arrow: "Poisoning the plant causes it to deal additional Chaos Damage per second equal to 67% of Poison Damage per second"
	after.VineArrowPlayer = function(X, out)
		if X.part() == 1 and X.on("PlantPoisoned") then out.OurWhole = { plant = 1 + X.stat("poison_vine_arrow_vine_stored_poison_damage_+%_final", nil, 2) / 100 } end
	end
	-- Oil: "Once Ignited, Oil Ground adds 150% of this Attack's Fire Damage as unscalable Damage to the Ignite". An Ignite burns for 20% of its damage a second
	for id, part in pairs({ OilGrenadePlayer = 2, OilBarragePlayer = 2 }) do
		after[id] = function(X, out)
			if X.part() ~= part or not X.on("OilIgnited") then return end
			local hit = out.MainHand and out.MainHand.FireStoredCombinedAvg or out.FireStoredCombinedAvg or 0
			local n = hit * X.stat("skill_main_hand_total_attack_fire_damage_permyriad_to_add_as_unscalable_damage_to_oil_ground_ignite", nil, part) / 10000 * 0.2 * taken(X.env, "Fire", true)
			out.OurWhole = out.OurWhole or {}
			out.OurWhole.oil = n
		end
	end

	-- second parts that Full DPS adds, and how many Hits they are (itemskills.lua has the others). The Oil Ground itself does not hit
	for _, id in ipairs({ "OilGrenadePlayer", "OilBarragePlayer" }) do
		ourAlso[id] = { { 2, "asked", "OurOilIgnited" } }
		ourHitsOf[id] = function(part) return part == 2 and 0 or 1 end
	end

	-- ------------------------------------------------------------------ what needs the damage of all skills together (Calcs.lua, the end of Full DPS)
	-- each skill says what it adds to: Physical damage of Hits and over time, Bleeding, Corrupted Blood
	local function gather(X, out)
		local s = X.s
		local hits = (out.HitSpeed or out.Speed or 0) * (out.DpsMultiplier or out.MainHand and out.MainHand.DpsMultiplier or 1)
		local w = out.OurWhole or {}
		local physical, chaos = 0, 0
		local passes = {}
		for _, o in ipairs({ out.MainHand or false, out.OffHand or false }) do if o and (o.AverageHit or 0) > 0 then passes[#passes + 1] = o end end
		if #passes == 0 then passes[1] = out end
		for _, o in ipairs(passes) do
			local crit, lands = (o.CritChance or out.CritChance or 0) / 100, (o.HitChance or out.HitChance or 100) / 100 / #passes
			if #passes == 2 and s.skillData.doubleHitsWhenDualWielding then lands = lands * 2 end
			physical = physical + ((o.PhysicalHitAverage or 0) * (1 - crit) + (o.PhysicalCritAverage or 0) * crit) * lands
			chaos = chaos + ((o.ChaosHitAverage or 0) * (1 - crit) + (o.ChaosCritAverage or 0) * crit) * lands
		end
		w.physicalHits = physical * hits
		w.chaosHits, w.chaosDot = chaos * hits, out.ChaosDot or 0
		w.physicalDot = out.PhysicalDot or 0
		w.bleeds = (out.BleedDPS or 0) > 0 and hits * (out.HitChance or 100) / 100 * (out.BleedChance or out.MainHand and out.MainHand.BleedChance or 0) / 100 * out.BleedDPS * (out.BleedDuration or 0) or 0
		w.ruptures = w.physicalHits * X.stat("apply_ruptured_bleeding_as_%_of_physical_damage_dealt", nil, X.part()) / 100
		local blood = X.stat("inflict_%_of_damage_as_corrupted_blood_on_hit", nil, 1)
		if blood > 0 then w.corrupts, w.cannot = (out.TotalDPS or 0) * blood / 100, out.TotalDPS or 0 end
		return w
	end
	local arena = { WeaponmasterBloodLossReservationPlayer = "skill_grants_%_of_physical_hit_damage_you_deal_causes_additional_blood_loss" }

	-- Boils on enemies that are not Unique: each 0.33% a second of the Corrupted Blood that is on them
	before.BloodBoilPlayer = function(X)
		if X.asked("Boils") > 0 then X.s.skillData.PhysicalDot = X.asked("Boils") * X.asked("BoilBlood") * X.stat("blood_boil_phys_damage_per_minute_%_corrupted_blood") / 100 / 60 end
	end

	-- ------------------------------------------------------------------ Minions
	-- Summon Infernal Hound: Ignites "as though dealt Base Fire Damage equal to 20% of Minion's Maximum Life"
	local minionAfter = {}
	minionAfter.SummonInfernalHoundPlayer = function(X, out)
		local m = X.env.minion
		local hit = (out.Life or 0) * X.stat("infernal_familiar_minion_burns_for_%_max_life") / 100
		local magnitude = calcLib.mod(m.modDB, { keywordFlags = KeywordFlag.Ignite }, "AilmentMagnitude")
		out.IgniteDPS = max(out.IgniteDPS or 0, hit * 0.2 * magnitude * taken(X.env, "Fire", true))
	end
	-- Holyflame Link: 49 to 69 Fire and 2% of your maximum Life with the Attacks of one linked Minion
	local function link(X)
		local h = find(X.env, "HolyflameLinkPlayer")
		local s, m = X.s, X.env.minion
		if not h or not X.on("Linked") or not s.minion or not first(X.env, s, function(o) return o.minion and true end) then return end
		local bodies = max(1, (L.calcs.getActiveSkillCount(s)))
		local life = (X.env.player.output.Life or 0) * X.stat("flame_link_added_fire_attack_damage_from_life_%", h) / 100
		for name, stat in pairs({ FireMin = "flame_link_minimum_fire_attack_damage", FireMax = "flame_link_maximum_fire_attack_damage" }) do
			m.mainSkill.skillModList:ReplaceMod(name, "BASE", (X.stat(stat, h) + life) / bodies, "Holyflame Link", ModFlag.Attack)
		end
	end


	-- ------------------------------------------------------------------ supports
	local function said(e, stat) return calcLib.ourHasStat(e.grantedEffect, e.grantedEffect.statSets[1], stat) and calcLib.buildSkillInstanceStats(e, e.grantedEffect, e.grantedEffect.statSets[1])[stat] or 0 end
	-- the skill the support is on that sets this one off. what: as X.source
	local function own(X, what, cond)
		local gem = X.s.activeEffect.srcInstance
		return X.source(function(o) return L.supports(o, gem) and (not cond or cond(o)) end, what)
	end
	local function kindOf(id) local t = id:find("Attack") and T.Attack or T.Spell return function(o) return o.skillTypes[t] end end
	local function there(X, name) return X.env.enemyDB:Flag(nil, "Condition:" .. name) end
	local function pace(id, work) paces[id] = L.pace(id, work) end
	local function per(id, name) pace(id, function(X) return min(X.asked(name), X.most()) end) end
	for _, id in ipairs({ "TriggeredExplosiveGrowthPlayer", "TriggeredExplosiveGrowthPlayerTwo", "TriggeredExplosiveGrowthAttackPlayer", "TriggeredExplosiveGrowthAttackPlayerTwo" }) do per(id, "PlantsOvergrow") end
	for _, id in ipairs({ "TriggeredDeadlyCurrentPlayer", "TriggeredDeadlyCurrentAttackPlayer" }) do per(id, "Currents") end
	for _, id in ipairs({ "TriggeredSupportSplinteringIceIceFragmentSpellPlayer", "TriggeredSupportSplinteringIceIceFragmentAttackPlayer" }) do per(id, "Splinters") end
	per("TriggeredLightningBurstPlayer", "RodBeams")
	per("TriggeredQuillburstPlayer", "QuillBursts")
	-- "Trigger Bone Spire on hitting Pinned enemies"
	pace("TriggeredBoneSpirePlayer", function(X)
		if not there(X, "Pinned") then return 0 end
		local rate, from = own(X)
		return min(rate, X.most()), from
	end)
	-- (own() leaves out a source with a rate of its own, such as Repulsion's wave)
	local function hit(X, what, cond)
		local gem = X.s.activeEffect.srcInstance
		return X.source(function(o) return L.supports(o, gem) and (not cond or cond(o)) end, what, true)
	end
	-- What a support sets off only when its text's condition is met (28 Dec 2026: every Hit set these off, against any enemy).
	-- "Consume Fully Broken Armour on Hit to Trigger ...", and the supported skill cannot break it itself: one for each time another skill does.
	-- Armour Explosion: "when they Fully Break an enemy's Armour"
	for _, id in ipairs({ "TriggeredArmourImplosionPlayer", "TriggeredRuneforgedBladesPlayer", "TriggeredBattershoutExplosionPlayer", "TriggeredArmourExplosionPlayer" }) do
		pace(id, function(X)
			local rate, from = hit(X, id == "TriggeredBattershoutExplosionPlayer" and "use" or nil)
			-- Runeforged Blades costs Runic Ward each time (7 at level 1, the game's CostTypes): with less than that it cannot fire (28 Dec 2026)
			local price = (X.s.activeEffect.grantedEffectLevel or X.s.activeEffect.grantedEffect.levels[X.s.activeEffect.level or 1] or { }).cost
			if price and price.Ward and (X.env.player.output.Ward or 0) < price.Ward then return 0, from end
			return min(X.asked("ArmourBroken"), rate, X.most()), from
		end)
	end
	-- "on Hit against Ignited targets"
	for _, id in ipairs({ "TriggeredVolcanicEruptionPlayer", "TriggeredFanTheFlamesPlayer", "TriggeredFanTheFlamesPlayerTwo", "TriggeredFanTheFlamesSpellPlayer", "TriggeredFanTheFlamesSpellPlayerTwo" }) do
		local kind = id:find("Spell") and T.Spell or T.Attack
		pace(id, function(X)
			local rate, from = hit(X, nil, function(o) return o.skillTypes[kind] end)
			return there(X, "Ignited") and min(rate, X.most()) or 0, from
		end)
	end
	-- "with Killing Blows": the calculator took every Hit for one
	for _, id in ipairs({ "TriggeredBoneShrapnelPlayer", "TriggeredSupportFrozenSpiteIceFragmentPlayer", "TriggeredLightningDetonateDeadPlayer", "TriggeredSupportDismemberPlayer" }) do
		pace(id, function(X)
			local rate, from = hit(X)
			return min(X.asked("KillsBeside"), rate, X.most()), from
		end)
	end
	-- "to the next 6 enemies Hit by Supported Skills after you Retaliate with Thorns": the calculator took every Hit for one. (Barbs III's "twice" is
	-- in its damage)
	for id, next in pairs({ TriggeredBarbsPlayer = 4, TriggeredBarbsPlayerTwo = 6, TriggeredBarbsPlayerThree = 1 }) do
		pace(id, function(X)
			local rate, from = hit(X)
			return min(X.asked("ThornsASecond") * next, rate), from
		end)
	end
	-- Deadly Resolve: "Gain a stage every 1 second", "Expend a stage when a target Hits you"
	pace("TriggeredDeadlyResolvePlayer", function(X) local _, from = own(X, "use") return min(X.asked("HitsTaken"), 1), from end)
	-- Bloodhound's Mark: "will Activate, Consuming itself to Trigger Blood Explosion, when they are Heavy Stunned"
	per("BloodhoundsMarkExplosionPlayer", "HeavyStuns")
	-- "causing them to Trigger an explosion on death", and a bomb "at your feet when they do" put you into Stealth: neither goes by your Hits
	per("TriggeredVolatileShadesExplosionPlayer", "ShadesDying")
	per("TriggeredExplosiveRetreatPlayer", "Stealths")
	-- a Charge the supported skill gives makes "your next 1 Attacks" call down Moonbeams, or "your next 3 Spell casts" set off Spark
	pace("TriggeredLunarBombardmentPlayer", function(X)
		local rate, from = X.source(function(o) return o.skillTypes[T.Attack] end, "use")
		return min(X.asked("ChargesMade"), rate, X.most()), from
	end)
	for _, id in ipairs({ "TriggeredEmpoweredSparkPlayer", "TriggeredEmpoweredSparkPlayerTwo" }) do
		pace(id, function(X)
			local rate, from = X.source(function(o) return o.skillTypes[T.Spell] end, "use")
			return min(X.asked("ChargesMade") * 3, rate, X.most()), from
		end)
	end
	-- Gouge: "when inflicting Bleeding"
	pace("TriggeredSupportGougePlayer", function(X)
		local rate, from, d = hit(X)
		local out = d and d.Env.player.output or {}
		return min(rate * min(out.BleedChance or 0, 100) / 100, X.most()), from
	end)
	-- how often a Hit of the supported skill Shocks
	local function shocks(X, id)
		local rate, from, d = own(X, nil, kindOf(id))
		local out = d and d.Env.player.output or {}
		return rate * min(out.ShockChance or 0, 100) / 100, from
	end
	-- Static Shocks: 4 seconds on the target, a pulse every 0.65 seconds, one at a time
	for _, id in ipairs({ "TriggeredStaticShocksPlayer", "TriggeredStaticShocksAttackPlayer" }) do
		pace(id, function(X)
			local rate, from = shocks(X, id)
			return min(1, min(rate, X.most()) * X.lasts()) * 1000 / X.stat("grounding_shocks_pulse_delay_ms"), from
		end)
	end
	-- Shocking Rift: 5 pulses, each 20% stronger than the one before and the last with more damage, 25% faster for each Shock it Consumed. The next one
	-- needs them Shocked again
	for _, id in ipairs({ "TriggeredShockingRiftPlayer", "TriggeredShockingRiftAttackPlayer" }) do
		pace(id, function(X)
			local crowd = X.asked("ShockedTogether")
			local rate, from = shocks(X, id)
			if crowd < 3 or rate <= 0 then return 0 end
			local n, more = X.stat("shocking_rift_number_of_pulses"), X.stat("shocking_rift_damage_+%_final_per_pulse_performed")
			local last = X.part() == 2
			put(X.s, "Damage", "MORE", last and more * (n - 1) or more * (n - 2) / 2, "Pulses")
			local cycle = n * X.stat("shocking_rift_pulse_interval_ms") / 1000 / (1 + crowd * X.stat("shocking_rift_speed_+%_per_shock_consumed") / 100) + 1 / rate
			return (last and 1 or n - 1) / cycle, from
		end)
		ourAlso[id] = { { 2 } }
	end
	-- Catalysing Discharge: the element of the Ground Surface that boosted the skill, all with one cooldown
	local surfaces = { [2] = "Fire", [3] = "Lightning", [4] = "Cold" }
	for _, id in ipairs({ "TriggeredCatalysingDischargePlayer", "TriggeredCatalysingDischargeAttackPlayer" }) do
		pace(id, function(X)
			local k, n = surfaces[X.part()], 0
			for _, x in pairs(surfaces) do n = n + (X.on("Surface" .. x) and 1 or 0) end
			if not k or not X.on("Surface" .. k) then return 0 end
			local rate, from = own(X, "use", kindOf(id))
			return min(rate, X.most() / n), from
		end)
		ourAlso[id] = { { 2, "asked", "OurSurfaceFire" }, { 3, "asked", "OurSurfaceLightning" }, { 4, "asked", "OurSurfaceCold" } }
	end
	-- Elemental Discharge: "Only deals Damage of Elements matching Consumed Ailments". The supported Spell cannot inflict them itself
	pace("TriggeredElementalDischargePlayer", function(X)
		local rate, from = own(X)
		rate = min(rate, X.most())
		local best, each = 0, {}
		for _, k in ipairs({ "Fire", "Cold", "Lightning" }) do each[k] = min(X.asked("Consumed" .. k), rate) best = max(best, each[k]) end
		for k, name in pairs({ Fire = "Ignite", Cold = "Freeze", Lightning = "Shock" }) do
			if each[k] > 0 then put(X.s, "Condition:" .. name .. "Consumed", "FLAG", true, "Elemental Discharge") put(X.s, k .. "Damage", "MORE", (each[k] / best - 1) * 100, "Elements Consumed") end
		end
		return best, from
	end)
	-- Haemocrystals: 8% of what the Bleeding of another skill has still to deal, on average half as old as the Hits that inflict one come apart
	pace("TriggeredHaemocrystalsPlayer", function(X)
		local rate, from = own(X)
		local gem, best, bleed = X.s.activeEffect.srcInstance, 0, nil
		for _, o in ipairs(X.env.player.activeSkillList) do
			if o ~= X.s and counted(o) and not o.minion and not L.supports(o, gem) and L.isHit(X.env, o, nil, nil, true) then
				local d = L.data(X.env, o)
				local out = d and d.Env.player.output or {}
				local n, often = (out.BleedDPS or 0) * (out.BleedDuration or 0), (out.HitSpeed or out.Speed or 0) * (out.HitChance or 100) / 100 * min(out.BleedChance or 0, 100) / 100
				if n > best and often > 0 then best, bleed = n, { apart = 1 / often, lasts = out.BleedDuration } end
			end
		end
		if not bleed or not from then return 0 end
		X.s.ourFlat = { "Physical", best * (1 - min(bleed.apart, bleed.lasts) / 2 / bleed.lasts) * X.stat("support_haemocrystals_physical_damage_equal_to_%_of_remaining_bleed_damage") / 100 }
		local pieces, fuse = X.stat("base_number_of_projectiles"), X.stat("base_skill_detonation_time") / 1000
		return min(rate, X.most(), X.stat("active_skill_global_maximum_fragments_limit") / pieces / fuse) * min(1, bleed.lasts / bleed.apart), from
	end)
	ourHitsOf.TriggeredHaemocrystalsPlayer = function(_, n) return max(1, min(n("BloodFragments"), 6)) end
	-- Annihilation: a Cursed Ground that has stood for 7 seconds, two of them at most. 6 Hits, of the Curse's own kind of damage
	pace("SupportTriggeredAnnihilationPlayer", function(X)
		local gem, kinds = X.s.activeEffect.srcInstance, {}
		for _, o in ipairs(X.env.player.activeSkillList) do
			if L.supports(o, gem) and #kinds == 0 then for _, k in ipairs({ "Fire", "Cold", "Lightning", "Chaos" }) do if o.skillTypes[T[k]] then kinds[#kinds + 1] = k end end end
		end
		for _, k in ipairs(kinds) do put(X.s, "SkillPhysicalDamageConvertTo" .. k, "BASE", 100 / #kinds, "Annihilation") end
		return min(X.asked("CursedGrounds"), 2) / 7
	end)
	ourHitsOf.SupportTriggeredAnnihilationPlayer = function() return 6 end
	-- Burning Inscription: Ignited Ground where each Runic Inscription ends
	pace("TriggeredBurningRunesPlayer", function(X)
		if not X.on("OnInscription") then return 0 end
		return own(X, "use")
	end)
	-- Plague Burst: from an enemy beside this one that dies Poisoned
	pace("PlagueBurstPlayer", function(X)
		for _, k in ipairs({ "PhysicalMin", "PhysicalMax" }) do put(X.s, k, "BASE", X.asked("PlagueStored") * X.stat("plague_burst_%_stored_value_to_deal_as_physical_damage") / 100, "Plague") end
		return X.asked("PlagueBursts")
	end)

	-- Escalating Totems: 5% each second up to 20%, over the time a Totem stands
	before.SupportEscalatingTotemsPlayer = function(X, e, o)
		local mods, cfg = (o or X.s).skillModList, (o or X.s).skillCfg
		local lasts = mods:Sum("BASE", cfg, "TotemDuration") * max(calcLib.mod(mods, cfg, "TotemDuration"), 0)
		local each, most = said(e, "totem_skill_skill_speed_+%_per_second_of_totem_current_lifetime_up_to_cap"), said(e, "totem_skill_skill_speed_+%_from_totem_current_lifetime_cap")
		if lasts > 0 and each > 0 then
			local full = most / each
			put(X.s, "Speed", "INC", lasts > full and most * (1 - full / 2 / lasts) or each * lasts / 2, "Escalating Totems")
		end
	end
	-- Frostfire: a Freeze can be Consumed once, more often with what says so
	-- Minion Pact: "Only takes effect if you have a Minion with enough Life to drain the full amount" (a bolt of Living Lightning has 1; 28 Dec 2026)
	for _, id in ipairs({ "SupportMinionPactPlayer", "SupportMinionPactPlayerTwo" }) do
		before[id] = function(X, e)
			local drain = said(e, "support_minion_pact_user_life_%_removed_from_nearby_minion") / 100 * (X.env.player.output.Life or 0)
			put(X.s, "Condition:OurPactPaid", "FLAG", drain > 0 and minionLife(X) >= drain and X.env.modDB:Override(nil, "Multiplier:MinionPresenceCount") ~= 0, "Minion Pact")
		end
		looks[id] = true
	end
	before.SupportFrostfirePlayer = function(X, e)
		if there(X, "Frozen") then put(X.s, "AilmentMagnitude", "MORE", said(e, "support_frostfire_ignite_effect_+%_final_per_freeze_consumption") * max(1, X.asked("FreezeUses")), "Freeze Consumed", 0, KeywordFlag.Ignite) end
	end

	local more = {}
	L.supportFactors = more
	-- Seals: one each second, 6 at most, and each use breaks them all
	more.SupportSalvoPlayer = function(X, s, out, e)
		if (out.Speed or 0) <= 0 then return end
		return 1 + min(X.asked("SalvoHits"), said(e, "base_maximum_seals_for_skill"), 1000 / said(e, "base_skill_seal_gain_interval_ms") / out.Speed) * said(e, "skill_additional_projectiles_per_seal_broken")
	end
	-- a Seal for every 2 Blocks, 4 at most, and each is an Echo of half the damage
	more.SupportTulsAvalanche = function(X, s, out, e)
		if (out.Speed or 0) <= 0 then return end
		return 1 + 0.5 * min(X.asked("Blocks") / said(e, "skill_gain_seal_every_x_hits_blocked") / out.Speed, said(e, "base_maximum_seals_for_skill"))
	end
	-- Trickster's Shard: 4 Mimics within 5 seconds all cast it once more
	more.SupportTrickstersShardPlayer = function(X, s, out, e)
		return (out.Speed or 0) * 5 > 3 and 1 + (1 + said(e, "skill_used_by_fractured_mimic_spell_damage_+%_final") / 100) or 1
	end
	for _, id in ipairs({ "SupportWildshardsPlayer", "SupportWildshardsPlayerTwo" }) do
		more[id] = function(X, s, out, e) return 1 + said(e, "spell_skill_%_chance_to_fire_8_additional_projectiles_in_nova") / 100 * min(X.asked("CircleHits"), 8) end
	end
	-- a Wildshard for each cast, 20% chance for each, and all are gone when it happens: once in 2.51 casts
	more.SupportWildshardsPlayerThree = function(X, s, out, e)
		local each, casts, left = said(e, "spell_skill_%_chance_to_fire_8_additional_projectiles_in_nova_per_wildshard_stack") / 100, 0, 1
		if each <= 0 then return end
		for n = 1, ceil(1 / each) do casts, left = casts + left, left * (1 - min(n * each, 1)) end
		return 1 + min(X.asked("CircleHits"), 8) / casts
	end
	-- Spectral Projectiles: one for each Attack, and they fire when none was made for a while. Twinshot's needs 0.35 seconds: every Attack slower than
	-- that has one, and a faster one waits for it if that is worth it
	for _, id in ipairs({ "SupportSpectralTwinshotPlayer", "SupportSpectralVolleyPlayer", "SupportSpectralStaggershotPlayer" }) do
		more[id] = function(X, s, out, e)
			local speed = out.HitSpeed or out.Speed or 0
			if speed <= 0 then return end
			local by = (1 + said(e, "support_spectral_arrows_damage_+%_final_with_spectral_projectiles") / 100) / (1 + said(e, "support_spectral_arrows_damage_+%_final_with_non_spectral_projectiles") / 100)
			local shots = X.asked("SpectralShots")
			if shots > 0 then return 1 + min(shots / speed, 1) * by end
			if id == "SupportSpectralTwinshotPlayer" then return max(1, (1 + by) * min(1, 1000 / said(e, "support_spectral_arrows_base_duration_ms") / speed)) end
		end
	end
	-- Tectonic Slams: one more Aftershock ahead and one to each side
	more.SupportSlamAftershocksPlayer = function(X, s)
		if X.part() > 1 then return end
		local mods, cfg = s.skillModList, s.skillCfg
		local after = mods:More(cfg, "OurAftershockDamage")
		return 1 + min(X.asked("SideAftershocks"), 3) * after / (1 + mods:Sum("BASE", cfg, "AftershockChance") / 100 * after)
	end
	more.SupportMultiTrapPlayer = function(X, s, out, e) return 1 + min(X.asked("MoreTraps"), said(e, "base_number_of_additional_traps_to_attempt_to_throw")) end
	-- Crescendo: the whole sequence with its Final Strike twice, against the sequence as it is. { damage of a strike, how much longer it takes, how many }
	local sequences = {
		PrimalStrikesPlayer = { { 1, 0, 2 }, { 3, -35, 1 } }, IceStrikePlayer = { { 1, 0, 2 }, { 2, -50, 1 } }, TempestFlurryPlayer = { { 1, 0, 2 }, { 1, -35, 1, 3 }, { 3, -45, 1 } },
		HaemorrhagePlayer = { { 1, 0, 2 }, { 2, -25, 1 } }, WolfShredPlayer = { { 1, 0, 2 }, { 2, 35, 3 }, { 3, -55, 1, 2 } },
	}
	local function twice(X, s)
		local e = s.activeEffect
		if e.grantedEffect.id == "ShadowAssaultShadeStabPlayer" then return (2 / 4) / (1 / 3) end      -- (the Final Strike of three makes the Shade)
		local list = sequences[e.grantedEffect.id]
		if not list then return end
		local deals, takes, last, slow = 0, 0, 0, 0
		for _, x in ipairs(list) do
			local level = e.grantedEffect.statSets[x[1]].levels[e.level] or {}
			last, slow = (level.baseMultiplier or e.grantedEffect.levels[e.level] and e.grantedEffect.levels[e.level].baseMultiplier or 1) * (x[4] or 1), 1 / (1 + x[2] / 100)
			deals, takes = deals + last * x[3], takes + slow * x[3]
		end
		return max(1, (deals + last) / (takes + slow) / (deals / takes))      -- (you can, you need not)
	end
	more.SupportCrescendoPlayer, more.SupportCrescendoPlayerTwo = twice, twice
	-- what any skill of the build can have
	local function general(X, s, out)
		local n = 1
		-- (embodying Kaom every Slam is Boosted, not only as often as Fist of War lets it)
		if s.skillTypes[T.Slam] and X.on("Kaom") and find(X.env, "AncestralCryPlayer") then
			local boost, had = s.skillModList:Sum("BASE", s.skillCfg, "AncestralBoostMoreDamage") / 100, max(out.AncestralEmpowermentCombinedUptimeRatio or 0, out.AncestralEmpowermentUptimeRatio or 0, out.FistOfWarUptimeRatio or 0) / 100
			n = (1 + boost) / (1 + boost * min(had, 1))
		end
		if s.skillTypes[T.CreatesFissure] then n = n + min(X.asked("FissuresHit"), s.skillModList:Sum("BASE", s.skillCfg, "OurExtraFissures")) end
		-- Kulemak's Dominion: your Cascadable Spells come down around the Offerings too
		if X.asked("OfferingsThere") > 0 and cascades(s) then
			for _, o in ipairs(X.env.player.activeSkillList) do
				for _, e in ipairs(o.effectList) do
					if e.grantedEffect.id == "SupportKulemaksDominionPlayer" and not L.flags(X.env, o).disable then
						return n * (1 + X.asked("OfferingsThere") * (1 + said(e, "cascadeable_offering_support_offering_casted_spell_damage_+%_final") / 100))
					end
				end
			end
		end
		return n
	end
	-- Sevira's Malice: each Freeze it Consumes leaves 60% of the damage as Corrupted Blood
	local wholes = {}
	wholes.SupportSevirasMalicePlayer = function(X, out, e, w)
		local hits = (out.HitSpeed or out.Speed or 0) * (out.HitChance or 100) / 100
		if hits <= 0 then return end
		w.cannot = out.TotalDPS or 0
		w.corrupts = (w.corrupts or 0) + min(X.asked("FreezesASecond") / hits, 1) * w.cannot * said(e, "consume_freeze_on_hit_to_inflict_corrupted_blood_%_damage_dealt") / 100
	end
	-- Font of Blood, Font of Mana: a part of the Totem's Physical damage
	for id, x in pairs({ SupportBloodFountainPlayer = { "Life", "blood", "life" }, SupportManaFountainPlayer = { "Mana", "mana", "mana" } }) do
		wholes[id] = function(X, out, e, w)
			if not X.on("InFont") then return end
			-- (the Totem itself is shown: what its Skill deals)
			for _, o in ipairs(w.physicalHits == 0 and X.env.player.activeSkillList or {}) do
				if o ~= X.s and o.activeEffect.srcInstance == X.s.activeEffect.srcInstance and L.flags(X.env, o).hit then
					local d = L.data(X.env, o)
					w = d and d.Env.player.output.OurWhole or w
				end
			end
			do out[x[1] .. "LeechGainRate"] = (out[x[1] .. "LeechGainRate"] or 0) + w.physicalHits * said(e, "allies_in_font_of_" .. x[2] .. "_radius_leech_%_of_my_physical_damage_as_" .. x[3]) / 100 end
		end
	end

	-- ------------------------------------------------------------------ what the engine calls
	local function each(s, list, work)
		local seen = {}
		for _, e in ipairs(s.effectList or { s.activeEffect }) do
			local id = e.grantedEffect.id
			if list[id] and not seen[id] then seen[id] = true work(list[id], e) end
		end
	end
	-- supports on a Totem Skill that are about the Skill the Totem uses, which is one of its own there. work: a list of what each does
	local ofTotem = { AncestralWarriorTotemPlayer = true, SupportEscalatingTotemsPlayer = true, SupportBloodFountainPlayer = true, SupportManaFountainPlayer = true }
	local function parent(env, s, work)
		for _, o in ipairs(env.player.activeSkillList) do
			if o ~= s and o.socketGroup and o.socketGroup == s.socketGroup and o.skillTypes[T.SummonsTotem] and not s.skillTypes[T.SummonsTotem] and (L.flags(env, s).totem or o.activeEffect.srcInstance == s.activeEffect.srcInstance) then
				each(o, work, function(f, e) if ofTotem[e.grantedEffect.id] then f(e, o) end end)
			end
		end
	end
	local function called(list, call) return setmetatable({}, { __index = function(_, id) local f = list[id] return f and function(e, o) call(f, e, o) end end }) end
	local shared = {}      -- skills that change the others
	for id in pairs(factors) do shared[id] = true end
	function ourLooks(skill)      -- (its numbers depend on other skills: not kept from one calculation to the next)
		local yes = false
		each(skill, looks, function() yes = true end)
		for _, o in ipairs(skill.actor and skill.actor.activeSkillList or {}) do if shared[o.activeEffect.grantedEffect.id] then return true end end
		return yes
	end
	function ourBefore(env, actor)
		if not actor.mainSkill or actor ~= env.player and actor ~= env.minion then return end
		local X = L.tools(env, env.player)
		if actor == env.minion then link(X) each(X.s, L.minionBefore or {}, function(f, e) f(X, e) end) return end
		X.s.ourMost = nil
		each(X.s, before, function(f, e) f(X, e) end)
		-- Toxic Residue: the Poison of coated Projectiles. (An Ailment is not told that a Projectile caused it, so it is put on the skill; the gas, which
		-- no Projectile brings, is a part without that flag)
		local coated, set = X.s.skillModList:Sum("BASE", X.s.skillCfg, "OurCoating"), X.s.activeEffect.statSet
		if coated > 0 then
			local flags = set and set.skillFlags or X.s.skillFlags or { }
			put(X.s, "AilmentMagnitude", "MORE", flags.projectile and not flags.gasCloudPoison and coated or 0, "Toxic Residue", 0, KeywordFlag.Poison)
		end
		parent(env, X.s, called(before, function(f, e, o) f(X, e, o) end))
		-- Ancestral Cry: while you embody Kaom your Melee Strikes and Slams are Boosted, and Boosted Attacks turn Physical into Fire
		local cry, t = X.on("Kaom") and find(env, "AncestralCryPlayer"), X.s.skillTypes
		if cry and t[T.Attack] and t[T.Melee] and (t[T.Slam] or t[T.Strike]) then
			put(X.s, "Condition:AncestrallyBoosted", "FLAG", true, "Ancestral Cry")
			put(X.s, "Condition:OurKaomBoosted", "FLAG", true, "Ancestral Cry")
			put(X.s, "PhysicalDamageConvertToFire", "BASE", X.stat("ancestral_cry_non_skill_physical_to_fire_convert_%", cry), "Ancestral Cry")
		end
	end
	-- Raise Zombie: "25% increased effect of Empowerment on Raised Zombies": the more damage of those made with a Power Charge (OurZombieShare)
	L.minionBefore = L.minionBefore or {}
	L.minionBefore.RaiseZombiePlayer = function(X)
		local more, share = X.stat("power_charged_zombie_hit_damage_+%_final") / 100, min(X.asked("ZombieShare"), 100) / 100
		local effect, m = X.stat("raise_zombie_empowerment_effect_+%") / 100, X.env.minion.mainSkill
		if m and more * share * effect > 0 then m.skillModList:ReplaceMod("Damage", "MORE", ((1 + more * (1 + effect) * share) / (1 + more * share) - 1) * 100, "Effect of Empowerment", ModFlag.Hit) end
	end
	-- X.s is the skill that is worked out, out its numbers, part 1 of its Hits
	function ourFactor(env, s, out)
		if s.minion and env.minion and env.minion.mainSkill == s or not env.player.mainSkill or env.player.mainSkill ~= s then return 1 end
		local X = L.tools(env, env.player)
		local n = 1
		if s.ourMost and (out.Speed or 0) > s.ourMost then n = s.ourMost / out.Speed end
		for _, o in ipairs(env.player.activeSkillList) do
			local f = factors[o.activeEffect.grantedEffect.id]
			if f and o ~= s and not L.flags(env, o).disable then n = n * (f(X, s, out, o) or 1) end
		end
		each(s, more, function(f, e) n = n * (f(X, s, out, e) or 1) end)
		return n * general(X, s, out)
	end
	function ourAfter(env)
		local X = L.tools(env, env.player)
		local out = env.player.output
		each(X.s, after, function(f, e) f(X, out, e) end)
		if env.minion then each(X.s, minionAfter, function(f, e) f(X, env.minion.output, e) end) end
		out.OurWhole = gather(X, out)
		each(X.s, wholes, function(f, e) f(X, out, e, out.OurWhole) end)
		parent(env, X.s, called(wholes, function(f, e) f(X, out, e, out.OurWhole) end))
		for _, o in ipairs(env.player.activeSkillList) do
			local id = o.activeEffect.grantedEffect.id
			if arena[id] and not L.flags(env, o).disable then out.OurWhole.arena = X.stat(arena[id], o) end
			-- Whispers of the Damned: "Chaos damage taken by a linked target causes other linked targets to lose Life equal to 25% of damage taken",
			-- 10% less for each that is linked, 50% at most. Those your Chaos damage hits beside this enemy pass their share on to it
			if id == "WhispersOfTheDamnedPlayer" and X.asked("LinkedHit") > 0 then
				local others = X.asked("LinkedHit")
				out.OurWhole.linked = others * X.stat("dark_whispers_cry_share_%_damage", o) / 100 * (1 + max(X.stat("dark_whispers_cry_damage_shared_per_affected_target_+%_final", o) * (others + 1), X.stat("dark_whispers_cry_damage_shared_per_affected_target_+%_final_min", o)) / 100)
			end
			if id == "MomentOfVulnerabilityPlayer" and not L.flags(env, o).disable then out.OurWhole.visage = min(X.asked("VisageShare"), 100) / 100 * X.stat("time_rip_damage_share_%", o) / 100 end
		end
		if out.OurWhole.ruptures == 0 then out.OurWhole.ruptures = nil end
		-- (Blood Hunt: "Enemies lose Life equal to 25% of Consumed Blood Loss", with its explosion)
		local hunt = X.s.activeEffect.grantedEffect.id == "BloodHuntPlayer" and X.on("EachBleeding") and X.stat("blood_hunt_explosion_%_blood_loss_to_deal_as_life_loss", nil, 2)
		out.OurWhole.dash = (out.Speed or 0) > 0 and (hunt or X.stat("sword_dash_%_consumed_blood_loss_to_deal_as_life_loss")) / 100 or nil
	end
	-- all: Full DPS so far, wholes: what each skill said
	function ourWhole(all, wholes)
		local function sum(name) local n = 0 for _, w in ipairs(wholes) do n = n + (w[name] or 0) end return n end
		local function most(name) local n = 0 for _, w in ipairs(wholes) do n = max(n, w[name] or 0) end return n end
		local function add(name, dps)
			if dps > 0.005 then
				table.insert(all.skills, { name = name, dps = dps, count = 1 })
				all.combinedDPS = all.combinedDPS + dps
			end
		end
		all.igniteDPS, all.dotDPS = all.igniteDPS + sum("oil"), all.dotDPS + most("plant") * all.poisonDPS
		-- Haemorrhage: what is Ruptured is dealt at once, so the next Bleeding does its damage too; no more than all your Bleeding holds
		if sum("ruptures") > 0 then add("Ruptured Bleeding", min(sum("ruptures"), max(0, sum("bleeds") - all.bleedDPS))) end
		local function dots()
			local n = all.dotDPS
			for _, k in ipairs({ "bleedDPS", "igniteDPS", "burningGroundDPS", "poisonDPS", "gasCloudPoisonDPS", "necroticPoisonDPS", "causticGroundDPS", "decayDPS" }) do n = n + (all[k] or 0) end
			return n
		end
		-- Blood Loss: all Physical damage over time, and a part of the Hits with Blood of the Arena. Rending Dash turns half of it into lost Life
		if sum("dash") > 0 then add("Blood Loss", most("dash") * (all.bleedDPS + sum("physicalDot") + sum("physicalHits") * most("arena") / 100)) end
		if most("visage") > 0 then add("Moment of Vulnerability", most("visage") * (all.combinedDPS + dots())) end
		if most("linked") > 0 then add("Whispers of the Damned", most("linked") * (sum("chaosHits") + sum("chaosDot") + all.poisonDPS)) end
		-- Corrupted Blood: losing Life to other damage doubles it, up to the amount. "Hits that inflict Corrupted Blood cannot also remove" it
		if sum("corrupts") > 0 then add("Corrupted Blood", min(sum("corrupts"), max(0, all.combinedDPS - sum("cannot")) + dots())) end
	end
	return paces
end

if mode == "config" then
	local count, check, skillCount, skillCheck, settings = L.count, L.check, L.skillCount, L.skillCheck, L.settings
	-- (Stun buildup of any size is "while you have Stun Buildup" too, for Retaliate)
	local stun = count("multiplierOurOwnStun", "% of Heavy Stun buildup on you:", "OurOwnStun", "Kinetic Overload deals 10% more damage for each 5% when you let go, and Retaliate II Stuns by as much more. Left empty, none is counted.")
	local more = stun.apply
	stun.apply = function(val, modList, ...)
		more(val, modList, ...)
		if val > 0 then modList:NewMod("Condition:OurStunBuildup", "FLAG", true, "Config") end
	end
	-- the picked Command of a Minion (headless.lua shows these two while one is picked)
	local hits = count("multiplierOurCommandHits", "# of Hits of one use of the Command that reach the enemy:", "OurCommandHits", "The knives, embers, runes, bolts or ravens of one Command each Hit by themselves. A tornado of Ruzhan's Gambit Hits every 0.7 seconds for 4 seconds, the ravens of Mad Flight every 0.12 seconds for 5 seconds. Left empty, one Hit is counted.")
	hits.apply = function(val, modList) modList:NewMod("Multiplier:OurCommandHits", "BASE", math.max(val - 1, 0), "Config", { type = "Condition", var = "Combat" }) end
	table.insert(settings, hits)
	table.insert(settings, count("multiplierOurCommandUses", "# of times you use the picked Command each minute:", "OurCommandUses", "Adds the Command picked for your Minion to the damage of all your skills together. No more uses count than its cooldown allows. Left empty, that total leaves the Command out."))
	table.insert(settings, skillCount("multiplierOurDemiseLife", "Maximum Life of the Minion that Explosive Demise blows up:", "OurDemiseLife", "DestructiveLinkSkeletonBombadierMinion", "The explosion deals additional Fire damage equal to 8% of that Minion's maximum Life, more with Quality. Left empty, that part counts for nothing."))
	-- settings that were there already and now show for these gems too
	for var, names in pairs({ twisterCold = { "Perfect Squall" }, twisterFire = { "Perfect Squall" }, twisterLightning = { "Perfect Squall" }, conditionOurOvergrown = { "Toxic Growth", "Toxic Pustules", "Poison Pustule" } }) do
		for _, v in ipairs(settings) do
			if v.var == var and v.ifSkill then
				v.ifSkill = type(v.ifSkill) == "table" and v.ifSkill or { v.ifSkill }
				for _, n in ipairs(names) do table.insert(v.ifSkill, n) end
			end
		end
	end
	local list = {
		check("conditionOurDestroyedEarly", "Are they destroyed at once by something else?", "OurDestroyedEarly", "Hazards, Ice Crystals and Shield Walls deal 80% less damage if something other than you destroys them within half a second."),
		check("conditionOurBladesPoison", "Blades from Poisoned enemies?", "OurBladesPoison", "They Poison on Hit, with 500% more Magnitude."),
		check("conditionOurBladesSpectral", "Spectral blades?", "OurBladesSpectral", "They Gain 50% of damage as Chaos damage."),
		check("conditionOurBladesElectric", "Electrified blades?", "OurBladesElectric", "They Gain 50% of damage as Lightning damage."),
		count("multiplierOurImpalesABlade", "Extra Impales each blade is made of:", "OurImpalesABlade", "Each additional Impale Extracted to create a blade makes it deal 100% more damage. Left empty, there is one Impale in each and none is added."),
		check("conditionOurBladesPrimed", "Are the Buried Blades primed?", "OurBladesPrimed", "Channel for one more attack time. Their explosions then deal 150% more damage."),
		check("conditionOurBladesCharged", "Are the Buried Blades charged with Lightning?", "OurBladesCharged", "They charge when Lightning beams Hit them. Their explosions then turn 60% of Physical damage into Lightning damage."),
		count("multiplierOurCulledPower", "Power of the enemy Crushing Fear kills:", "OurCulledPower", "Its shockwave deals 10% more damage for each. A normal enemy has 1, a Magic one 2, a Rare one 10 and a Unique one 20. Left empty, none is counted."),
		check("conditionOurDevoured", "Is Flame Breath Empowered by Devour?", "OurDevoured", "It then Gains 50% of damage as Lightning damage."),
		count("multiplierOurStakeImpales", "# of Impales on the enemy the stake is in:", "OurStakeImpales", "The explosion deals 15% more damage for each, up to 20 Impales. Left empty, none is counted."),
		stun,
		count("multiplierOurNovaReach", "How far out Enervating Nova hits, in % of its radius:", "OurNovaReach", "It deals up to 100% more damage at the far edge of the ring. Left empty, the enemy stands beside you."),
		count("multiplierOurSwarmAdvance", "# of Swarm's Advance:", "OurSwarmAdvance", "Each use that hits gives one, up to 50, and each makes the Swarm deal 2% more damage. Left empty, none is counted."),
		skillCount("multiplierOurSquireSkills", "# of different Skills your Squire used in the past 8 seconds:", "OurSquireSkills", "Summon Squire", "The Squire deals 20% more damage for each, the Skill it hits with among them. Left empty, only that one is counted."),
		skillCheck("conditionOurStoneGuard", "Do you have the Guard of Stone Ward?", "OurStoneGuard", "Stone Ward", "It lasts 6 seconds. Counted with all it can store."),
		skillCheck("conditionOurKaom", "Do you embody Kaom?", "OurKaom", "Ancestral Cry", "Needs 100 Glory, and lasts 8 seconds or more. Your Melee Strikes and Slams are then Ancestrally Boosted and turn all Physical damage into Fire damage. This shows those moments and not a whole fight."),
		skillCount("multiplierOurVictimLife", "Life of the Minion that is sacrificed:", "OurVictimLife", { "Abyssal Pact", "Bunkerbuster" }, "A part of it is the damage. Left empty: the most Life one of your Minions here has."),
		skillCheck("conditionOurFateAligned", "Do you cast the Spell the visage cast?", "OurFateAligned", "Align Fate", "Your next cast of the same Spell then deals 30% more damage. Off: only the casts of the visages are counted."),
		skillCount("multiplierOurTriskelionAreas", "# of Triskelion Cascade's 7 areas that hit the enemy:", "OurTriskelionAreas", "Triskelion Cascade", "The next Cascadable Spell comes down on you and on six areas around you. Left empty, it is not used."),
		skillCount("multiplierOurTornadoCopies", "Copied Projectiles of Tornado Shot that hit the enemy each second:", "OurTornadoCopies", "Tornado Shot", "It spits out 3 copies of each Projectile fired into it, in a ring. Counted with the first of your Projectile Attacks. Left empty, none hits."),
		skillCount("multiplierOurVortexCopies", "Copied Projectiles of Blazing Vortex that hit the enemy each second:", "OurVortexCopies", "Blazing Vortex", "It spits out 7 copies of each Projectile fired into it, in a ring. Counted with the first of your Projectile Attacks. Left empty, none hits."),
		skillCount("multiplierOurLinkedHit", "# of other linked enemies your Chaos damage hits as well:", "OurLinkedHit", "Whispers of the Damned", "Each passes 25% of the Chaos damage it takes on to every other linked enemy, 10% less for each that is linked and 50% less at most. Left empty, none is counted."),
		skillCheck("conditionOurPlantPoisoned", "Do you Poison the plant of Vine Arrow?", "OurPlantPoisoned", "Vine Arrow", "It then deals 67% of your best Poison as well."),
		skillCheck("conditionOurOilIgnited", "Is the Oil under the enemy Ignited?", "OurOilIgnited", { "Oil Grenade", "Oil Barrage" }, "A Detonator Skill or Ignited Ground lights it. It then adds this Attack's Fire damage to the Ignite."),
		skillCount("multiplierOurBoils", "# of Blood Boils on the enemy:", "OurBoils", "Blood Boil", "One every 1.5 seconds on enemies in your Presence that are not Unique. Left empty, none is there."),
		skillCount("multiplierOurBoilBlood", "Corrupted Blood on the enemy:", "OurBoilBlood", "Blood Boil", "Each Blood Boil makes the enemy take 0.33% of it as Physical damage each second."),
		skillCheck("conditionOurLinked", "Is Holyflame Link on one of your Minions?", "OurLinked", "Holyflame Link", "Its Attacks then deal added Fire damage. Counted for one Minion, the first of your Minion Skills."),
		skillCount("multiplierOurVisageShare", "% of the time you hit the enemy's visage as well:", "OurVisageShare", "Moment of Vulnerability", "The visage passes 98% of the damage it takes on to the enemy. It appears for an enemy that is Primed for Stun, Electrocution or Freeze, once in 10 seconds. Left empty, it counts for nothing."),
		skillCount("multiplierOurBladesThere", "# of Wind Blades on the enemy when you hit it with this:", "OurBladesThere", { "Rending Dash", "Siege of Sands", "Sand Dash" }, "10 at most. Each stores 20% of the Physical damage of the Hit that left it, and this sets them off with much more. Left empty, none is there."),
	}
	for _, k in ipairs({ "Fire", "Cold", "Lightning" }) do
		list[#list + 1] = skillCheck("conditionOurTornado" .. k, "Has Tornado absorbed " .. ({ Fire = "Ignited", Cold = "Chilled", Lightning = "Shocked" })[k] .. " Ground?", "OurTornado" .. k, "Tornado", "It then deals " .. k .. " damage over time as well.")
	end
	for _, x in ipairs({
		skillCount("multiplierOurPlantsOvergrow", "Plants that Overgrow beside the enemy each second:", "OurPlantsOvergrow", { "Accelerated Growth", "Malignant Growth" }, "Each then grows a flower that explodes. Left empty, none is counted."),
		skillCount("multiplierOurCurrents", "Coursing Currents that hit the enemy each second:", "OurCurrents", "Coursing Current", "They fly from the enemy you Shocked to Drenched ones around it, so this enemy is only hit by those that come from another. Left empty, none does."),
		skillCount("multiplierOurSplinters", "Ice Fragments that hit the enemy each second:", "OurSplinters", "Splintering Ice", "Your Ice Crystals let one go for a set amount of Life they lose, no more than 5 a second. Left empty, none hits."),
		skillCount("multiplierOurRodBeams", "Chaining Lightning beams that hit the enemy each second while it has the Grounding Rod:", "OurRodBeams", "Grounding Rod", "It has one while it is Electrocuted. Each beam sets off a Lightning Burst, no more than one every 0.3 seconds. Left empty, none is counted."),
		skillCount("multiplierOurQuillBursts", "Quill Bursts that hit the enemy each second:", "OurQuillBursts", "Quill Burst", "It cannot hit the enemy it came from, only those beside it. Your next 3 Hits after you Retaliate with Thorns have one. Left empty, none hits."),
		skillCount("multiplierOurShockedTogether", "# of Shocked enemies within 4 metres of each other:", "OurShockedTogether", "Electromagnetism", "3 or more make a Shocking Rift. It Consumes the Shocks and pulses faster for each. Left empty, there is none."),
		skillCheck("conditionOurSurfaceFire", "Is the skill boosted by Ignited Ground?", "OurSurfaceFire", "Catalysing Elements", "Each use then sets off a Fire Discharge, no more than one every half second."),
		skillCheck("conditionOurSurfaceCold", "Is the skill boosted by Chilled Ground?", "OurSurfaceCold", "Catalysing Elements", "Each use then sets off a Cold Discharge, no more than one every half second."),
		skillCheck("conditionOurSurfaceLightning", "Is the skill boosted by Shocked Ground?", "OurSurfaceLightning", "Catalysing Elements", "Each use then sets off a Lightning Discharge, no more than one every half second."),
		skillCount("multiplierOurBloodFragments", "# of Haemocrystals' 4 Fragments that hit the enemy:", "OurBloodFragments", "Haemocrystals", "There are 6 if the Bleeding is Aggravated. They can all hit the same enemy. Left empty, one does."),
		skillCount("multiplierOurCursedGrounds", "# of Cursed Grounds under the enemy that stand for 7 seconds:", "OurCursedGrounds", "Hayoxi's Fulmination", "2 at most. Annihilation then comes down on it and hits 6 times. Left empty, none is counted."),
		skillCheck("conditionOurCoated", "Do your Projectiles pass through the gas cloud (Toxic Residue)?", "OurCoated", "Toxic Residue", "They then Poison on Hit, with 15% more Magnitude."),
		skillCheck("conditionOurEngulfed", "Is the enemy Engulfed in Darkness?", "OurEngulfed", "Fire Trap", "The gem's Quality then gives Extra Chaos Damage."),
		skillCheck("conditionOurTrapsDetonated", "Do you set off your Traps with Detonate?", "OurTrapsDetonated", "Detonate", "The gem's Quality gives the Traps it sets off more damage or area."),
		skillCheck("conditionOurSeismic", "Is your Slam Empowered by Seismic Cry?", "OurSeismic", "Seismic Cry", "It then causes one more Aftershock. The Warcry Empowers a few Slams each time an enemy is Heavy Stunned, so this shows those Slams and not a whole fight."),
		skillCheck("conditionOurAnvilIgnited", "Is your Anvil Ignited?", "OurAnvilIgnited", "Molten Forge", "Its shockwaves then Gain 50% of Physical Damage as Extra Fire Damage."),
		skillCheck("conditionOurDrenched", "Does the enemy stand in your Thunderstorm?", "OurDrenched", "Thunderstorm", "It is then Drenched: 50% more chance to Shock it and 25% more Freeze buildup."),
		skillCount("multiplierOurIceStages", "Stages of your Arctic Armour:", "OurIceStages", "Arctic Armour", "5 at most. With the right Quality each gives you more Armour. Left empty, none is counted."),
		skillCheck("conditionOurTimeSand", "Does Siege of Time spend Time-Infused Sand?", "OurTimeSand", "Siege of Time", "With 30 of it, the Skill and its Sand Dashes deal 100% more Damage."),
		skillCheck("conditionOurOnInscription", "Does the enemy stand on the Burning Inscription?", "OurOnInscription", "Burning Inscription", "Ignited Ground is left where a Runic Inscription ends."),
		skillCount("multiplierOurPlagueBursts", "Poisoned enemies that die beside this one each second:", "OurPlagueBursts", "Bursting Plague", "Each bursts with the Plague it had. Left empty, none is counted."),
		skillCount("multiplierOurPlagueStored", "Plague of an enemy that bursts:", "OurPlagueStored", "Bursting Plague", "Your Poison adds as much as it deals each second, up to 20% of the enemy's maximum Life."),
		skillCount("multiplierOurArmourBroken", "How often the enemy's Armour is Fully Broken each second:", "OurArmourBroken", { "Armour Implosion", "Runeforged Blades", "Battershout", "Armour Explosion" }, "Each time sets one off. For Armour Explosion the supported Skill has to break it, for the others another Skill. Runeforged Blades also needs Runic Ward to pay for it. Left empty, none is counted."),
		-- The game's words: "This Skill's cooldown can be bypassed by expending an Endurance Charge" (a Frenzy Charge for Ice-Tipped Arrows), and
		-- "Supported Warcries spend 15 Rage to bypass their Cooldown, instead of an Endurance Charge" (28 Dec 2026: such uses were never counted)
		skillCount("multiplierOurCooldownSkips", "Uses that skip the cooldown each second (a Charge or Rage spent):", "OurCooldownSkips", { "Infernal Cry", "Seismic Cry", "Ferocious Roar", "Fortifying Cry", "Arctic Howl", "Intimidate", "Ice-Tipped Arrows" }, "An Endurance Charge skips a Warcry's cooldown, with Enraged Warcry Rage does (20, or 15 with rank II). A Frenzy Charge does it for Ice-Tipped Arrows. 0.2 is one every 5 seconds. Left empty, none is counted."),
		skillCount("multiplierOurFreezeUses", "How often one Freeze can be Consumed:", "OurFreezeUses", "Frostfire", "The Ignite is 25% stronger for each. Left empty: once."),
		skillCount("multiplierOurChargesMade", "Charges the supported Skill gives you each second:", "OurChargesMade", { "Lunar Bombardment", "Polar Sparks" }, "Frenzy Charges for Lunar Bombardment: your next Attack then calls down Moonbeams, once every 2 seconds at most. Power Charges for Polar Sparks: your next 3 Spells then set off Spark. 0.2 is one every 5 seconds. Left empty, none is counted."),
		skillCount("multiplierOurShadesDying", "Shades of yours that die beside the enemy each second:", "OurShadesDying", "Shade Explosion", "Each explodes once. 0.125 is one every 8 seconds. Left empty, none is counted."),
		skillCount("multiplierOurStealths", "Times the supported Skill puts you into Stealth each second:", "OurStealths", "Escape Bomb", "Each drops one bomb at your feet. 0.125 is once every 8 seconds. Left empty, none is counted."),
		skillCount("multiplierOurFreezesASecond", "Freezes you Consume each second:", "OurFreezesASecond", "Sevira's Malice", "Each turns into Corrupted Blood of 60% of the damage. This skill cannot Freeze by itself. Left empty, none is counted."),
		skillCount("multiplierOurSalvoHits", "# of Salvo's extra Projectiles that hit the enemy each use:", "OurSalvoHits", "Salvo", "One for each second since the last use, 6 at most, and they fly in random directions. Left empty, none hits."),
		skillCount("multiplierOurCircleHits", "# of the 8 Projectiles in a circle that hit the enemy:", "OurCircleHits", { "Wildshards I", "Wildshards II", "Sione's Temper" }, "Left empty, none hits."),
		skillCount("multiplierOurSpectralShots", "Spectral Projectiles that hit the enemy each second:", "OurSpectralShots", { "Spectral Twinshot", "Spectral Volley", "Spectral Staggershot" }, "Each Attack makes one, and they fire when you have made none for a while. No more than your Attacks. Left empty: with Spectral Twinshot one for each Attack, with the others none."),
		skillCount("multiplierOurSideAftershocks", "# of Tectonic Slams' extra Aftershocks that hit the enemy:", "OurSideAftershocks", "Tectonic Slams", "3 at most: one ahead and one to each side. Left empty, none hits."),
		skillCount("multiplierOurMoreTraps", "# of Multitrap's 2 more Traps that hit the enemy:", "OurMoreTraps", "Multitrap", "Left empty, none does."),
		count("multiplierOurFissuresHit", "# of additional Fissures that hit the enemy:", "OurFissuresHit", "Of those your supports, gear and passives add to a use. Left empty, none does."),
		skillCount("multiplierOurOfferingsThere", "# of Offerings beside the enemy:", "OurOfferingsThere", "Kulemak's Dominion", "Your Cascadable Spells come down around each of them too, with half the damage. Left empty, none is counted."),
		skillCheck("conditionOurInFont", "Do you stand in the Font of your Totem?", "OurInFont", { "Font of Anger", "Font of Blood", "Font of Mana" }, "It reaches 4 metres."),
		skillCheck("conditionOurBurningKill", "Killed an enemy you Ignited in the past 8 seconds?", "OurBurningKill", "Combustion", "Your Attacks then deal added Fire damage."),
		skillCheck("conditionOurAfterFork", "Is the enemy hit by the Projectiles after they Fork?", "OurAfterFork", "Sin's Lament", "They Fork on a Frozen enemy and then deal added Cold damage. They cannot come back to the enemy they Forked on."),
		skillCount("multiplierOurCrystalLife", "Life of the Ice Crystal you destroyed:", "OurCrystalLife", "Verglas", "Gives 1% of damage as Extra Cold for each 2000 for 6 seconds. Left empty, none is counted."),
		skillCheck("conditionOurLastGasp", "Are your Minions down to 0 Life?", "OurLastGasp", "Tecrod's Revenge", "They fight on for 20 seconds with 40% increased Attack and Cast Speed."),
		skillCount("multiplierOurMinionSouls", "# of Souls your Minions have eaten:", "OurMinionSouls", "Tecrod's Revenge", "1% increased Skill Speed for each, 50 at most, and only while they are down to 0 Life. Left empty, none is counted."),
		skillCheck("conditionOurUsedWhenReady", "Do you use the skill whenever it is ready?", "OurUsedWhenReady", "Second Wind III", "Each use gives back 1% of maximum Life for each second of its Cooldown."),
	}) do list[#list + 1] = x end
	for _, x in ipairs({ { "Fire", "Ignites" }, { "Cold", "Freezes" }, { "Lightning", "Shocks" } }) do
		list[#list + 1] = skillCount("multiplierOurConsumed" .. x[1], x[2] .. " the supported Spell Consumes each second:", "OurConsumed" .. x[1], "Elemental Discharge", "It cannot inflict them itself: another skill has to. Each sets off a Discharge. Left empty, none is counted.")
	end
	return list
end
