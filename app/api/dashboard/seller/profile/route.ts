import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectToDB } from "@/lib/db";
import { requireApiRole } from "@/lib/apiAuth";
import { signupSchema, splitSignupName } from "@/lib/auth/signup-schema";
import { getUserName } from "@/lib/user-name";
import User from "@/models/User";

const profileSchema = z.object({
  name: signupSchema.shape.fullName,
  email: z.string().trim().email().optional(),
  bio: z.string().trim().max(1000).optional(),
});

export async function PUT(req: NextRequest) {
  try {
    const auth = await requireApiRole(req, ["buyer", "seller", "admin"]);
    if (auth.response) return auth.response;
    const parsed = profileSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ message: parsed.error.issues[0]?.message || "Invalid profile details" }, { status: 400 });
    }
    await connectToDB();
    const user = await User.findById(auth.user.id);
    if (!user) return NextResponse.json({ message: "User not found" }, { status: 404 });
    // Account email changes require a separate verification flow.
    if (parsed.data.email && parsed.data.email.toLowerCase() !== user.email.toLowerCase()) {
      return NextResponse.json({ message: "Email changes are not available from profile settings." }, { status: 400 });
    }
    const { firstName, lastName } = splitSignupName(parsed.data.name);
    user.firstName = firstName;
    user.lastName = lastName;
    if (parsed.data.bio !== undefined) user.bio = parsed.data.bio;
    await user.save();
    return NextResponse.json({
      message: "Profile updated successfully",
      user: { id: String(user._id), _id: String(user._id), name: getUserName(user), firstName, lastName, email: user.email, role: user.role, bio: user.bio || "" },
    });
  } catch (error) {
    console.error("[PROFILE_UPDATE_ERROR]", error);
    return NextResponse.json({ message: "Unable to update profile" }, { status: 500 });
  }
}
