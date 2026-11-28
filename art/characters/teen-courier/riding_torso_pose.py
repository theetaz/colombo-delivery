"""Measured torso-pose prototype for the reviewed teen courier rig.

This module does not save or export assets.  It operates on the provider's
actual torso chain with world-space joint rotations, keeping the hip midpoint
fixed at the requested bicycle contact point.
"""

from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector


LEG_ROOTS = ("tripo::0_Left_Limb_0", "tripo::0_Right_Limb_0")
TORSO_CHAIN = ("tripo::Head_0", "tripo::Spine_0", "bone_3")


def runtime_to_blender(point: tuple[float, float, float]) -> Vector:
    """Convert Three.js +Y-up/-Z-forward coordinates to Blender coordinates."""
    x, y, z = point
    return Vector((x, -z, y))


def world_bone_head(armature: bpy.types.Object, bone_name: str) -> Vector:
    return armature.matrix_world @ armature.pose.bones[bone_name].head


def rotate_pose_bone_world(
    armature: bpy.types.Object,
    bone_name: str,
    axis_world: Vector,
    angle_degrees: float,
) -> None:
    """Rotate a pose bone about its current head using an exact world matrix."""
    pose_bone = armature.pose.bones[bone_name]
    current_world = armature.matrix_world @ pose_bone.matrix
    pivot = armature.matrix_world @ pose_bone.head
    rotation = (
        Matrix.Translation(pivot)
        @ Matrix.Rotation(math.radians(angle_degrees), 4, axis_world.normalized())
        @ Matrix.Translation(-pivot)
    )
    pose_bone.matrix = armature.matrix_world.inverted() @ rotation @ current_world
    bpy.context.view_layer.update()


def pose_riding_torso(
    armature: bpy.types.Object,
    *,
    hip_runtime: tuple[float, float, float] = (0.0, 1.03, 0.25),
    lean_degrees: float = 38.0,
) -> dict[str, tuple[float, float, float] | float]:
    """Lean the torso forward while preserving the requested hip midpoint.

    The total forward lean is distributed 37/34/29 percent across the lower,
    middle and upper torso. ``bone_4`` counter-rotates by 55 percent of the
    lean so the neck/head keep a practical forward gaze.
    """
    required = {*LEG_ROOTS, *TORSO_CHAIN, "bone_4"}
    missing = sorted(required.difference(armature.pose.bones.keys()))
    if missing:
        raise ValueError(f"Missing reviewed-rig bones: {', '.join(missing)}")

    hip_before = sum((world_bone_head(armature, name) for name in LEG_ROOTS), Vector()) / 2
    hip_target = runtime_to_blender(hip_runtime)
    armature.location += hip_target - hip_before
    bpy.context.view_layer.update()

    # In Blender source space the courier faces +Y. Negative world-X rotation
    # carries a vertical torso toward +Y without hinging the armature object.
    # The provider's overlapping parent chain amplifies these world rotations;
    # measured factors below sum to .362 to produce a 38-degree anatomical
    # hip-to-shoulder lean on the reviewed rest pose.
    shares = (.134, .123, .105)
    for bone_name, share in zip(TORSO_CHAIN, shares):
        rotate_pose_bone_world(armature, bone_name, Vector((1, 0, 0)), -lean_degrees * share)

    shoulder_center = (
        world_bone_head(armature, "tripo::1_Left_Limb_0")
        + world_bone_head(armature, "tripo::1_Right_Limb_0")
    ) / 2
    torso_vector = shoulder_center - hip_target
    achieved = math.degrees(math.atan2(torso_vector.y, torso_vector.z))
    distributed_achieved = achieved
    rotate_pose_bone_world(armature, "bone_4", Vector((1, 0, 0)), lean_degrees * .55)

    hip_after = sum((world_bone_head(armature, name) for name in LEG_ROOTS), Vector()) / 2
    shoulder_center = (
        world_bone_head(armature, "tripo::1_Left_Limb_0")
        + world_bone_head(armature, "tripo::1_Right_Limb_0")
    ) / 2
    hand_errors = {}
    for side, x in (("L", -.285), ("R", .285)):
        endpoint = armature.matrix_world @ armature.pose.bones[f"tripo::1_{'Left' if side == 'L' else 'Right'}_Limb_2"].tail
        hand_errors[side] = round((endpoint - Vector((x, .41, 1.04))).length, 4)
    return {
        "leanDegrees": lean_degrees,
        "distributedLeanDegrees": round(distributed_achieved, 3),
        "achievedHipShoulderLeanDegrees": round(achieved, 3),
        "hipBlender": tuple(round(value, 5) for value in hip_after),
        "hipRuntime": tuple(round(value, 5) for value in hip_runtime),
        "shoulderBlender": tuple(round(value, 5) for value in shoulder_center),
        "shoulderRuntime": tuple(round(value, 5) for value in (shoulder_center.x, shoulder_center.z, -shoulder_center.y)),
        "handEndpointErrorMeters": hand_errors,
    }


def _render_current_scene(output: Path) -> None:
    camera = bpy.context.scene.camera
    if camera is None:
        bpy.ops.object.camera_add(location=(4.2, -0.05, 1.32))
        camera = bpy.context.object
        bpy.context.scene.camera = camera
    camera.location = (4.2, -0.05, 1.32)
    camera.rotation_euler = (Vector((0, .0, .95)) - camera.location).to_track_quat("-Z", "Y").to_euler()
    scene = bpy.context.scene
    scene.render.resolution_x = 900
    scene.render.resolution_y = 720
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = str(output.resolve())
    bpy.ops.render.render(write_still=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path)
    parser.add_argument("--lean", type=float, default=38.0)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else None)
    armature = next(obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE")
    bpy.context.scene.frame_set(0)
    # Preserve the current riding limbs while preventing the baked action from
    # overwriting prototype matrix edits during dependency-graph updates.
    matrices = {bone.name: bone.matrix.copy() for bone in armature.pose.bones}
    if armature.animation_data:
        armature.animation_data.action = None
    for bone in armature.pose.bones:
        bone.matrix = matrices[bone.name]
    bpy.context.view_layer.update()
    result = pose_riding_torso(armature, lean_degrees=args.lean)
    print("TORSO_PROTOTYPE", result)
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        _render_current_scene(args.output)


if __name__ == "__main__":
    main()
