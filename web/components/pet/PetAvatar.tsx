"use client";
import type { GrowthStage, Species } from "@/lib/types";

const stages: GrowthStage[] = ["larva", "juvenile", "adult", "enlightened"];
const labels = { larva: "幼年", juvenile: "成长", adult: "成年", enlightened: "开悟" };

export default function PetAvatar({ species, stage, size = 120, animated = false }: {
  species: Species; stage: GrowthStage; size?: number; animated?: boolean;
}) {
  const index = Math.max(0, stages.indexOf(stage));
  return <div role="img" aria-label={`${labels[stage]}学习小龙`} data-species={species} data-stage={stage}
    className={`pet-portrait${animated ? " pet-portrait-alive" : ""}`}
    style={{ width: size, height: size, flexShrink: 0, backgroundImage: "url('/pets/learning-dragon.svg')", backgroundSize: "400% 100%", backgroundPosition: `${index * 100 / 3}% center`, backgroundRepeat: "no-repeat" }} />;
}
