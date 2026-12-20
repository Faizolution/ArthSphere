const express = require("express");
const { z } = require("zod");
const authMiddleware = require("../middleware/authMiddleware");
const businessContextMiddleware = require("../middleware/businessContextMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");
const { validateBody } = require("../middleware/securityMiddleware");
const { UserModel } = require("../model/UserModel");
const {
  BusinessMembershipModel,
} = require("../model/BusinessMembershipModel");
const { isValidObjectId } = require("../utils/monetary");
const { ServiceError } = require("../utils/ServiceError");
const { recordAuditEvent } = require("../services/auditService");

const router = express.Router();

const READ_ROLES = ["OWNER", "ADMIN", "MEMBER", "VIEWER"];
const MANAGE_ROLES = ["OWNER", "ADMIN"];

const inviteMemberSchema = z.object({
  email: z
    .string({ required_error: "Member email is required." })
    .trim()
    .toLowerCase()
    .email("A valid email address is required."),
  role: z
    .enum(["ADMIN", "MEMBER", "VIEWER"], {
      error: "Role must be one of ADMIN, MEMBER, or VIEWER.",
    })
    .default("MEMBER"),
});

const updateMemberRoleSchema = z.object({
  role: z.enum(["ADMIN", "MEMBER", "VIEWER"], {
    error: "Role must be one of ADMIN, MEMBER, or VIEWER.",
  }),
});

router.use(authMiddleware, businessContextMiddleware);

/**
 * GET /api/businesses/members
 * Lists authorized members for the active business.
 */
router.get("/", roleMiddleware(READ_ROLES), async (req, res, next) => {
  try {
    const memberships = await BusinessMembershipModel.find({
      businessId: req.businessId,
    })
      .populate("userId", "name email")
      .sort({ createdAt: 1 });

    return res.status(200).json({
      items: memberships
        .filter((m) => m.userId)
        .map((m) => ({
          id: m._id,
          userId: m.userId._id,
          name: m.userId.name,
          email: m.userId.email,
          role: m.role,
          joinedAt: m.createdAt,
        })),
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/businesses/members/invite
 * Adds an existing ArthSphere user to the current business with a specific role.
 */
router.post(
  "/invite",
  roleMiddleware(MANAGE_ROLES),
  validateBody(inviteMemberSchema),
  async (req, res, next) => {
    try {
      const { email, role } = req.body;

      if (role === "ADMIN" && req.role !== "OWNER") {
        throw new ServiceError(
          "Only a business OWNER can assign the ADMIN role.",
          "INSUFFICIENT_ROLE_PERMISSIONS",
          403
        );
      }

      const targetUser = await UserModel.findOne({ email });
      if (!targetUser) {
        throw new ServiceError(
          "No registered user found with that email address.",
          "USER_NOT_FOUND",
          404,
          { field: "email" }
        );
      }

      const existing = await BusinessMembershipModel.findOne({
        userId: targetUser._id,
        businessId: req.businessId,
      });
      if (existing) {
        throw new ServiceError(
          "This user is already a member of the business.",
          "MEMBER_EXISTS",
          409
        );
      }

      const membership = await BusinessMembershipModel.create({
        userId: targetUser._id,
        businessId: req.businessId,
        role,
      });

      await recordAuditEvent({
        businessId: req.businessId,
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        action: "MEMBER_INVITED",
        entityType: "BusinessMembership",
        entityId: membership._id,
        metadata: {
          invitedUserId: String(targetUser._id),
          invitedEmail: targetUser.email,
          assignedRole: role,
        },
        req,
      });

      return res.status(201).json({
        message: "Team member added successfully.",
        member: {
          id: membership._id,
          userId: targetUser._id,
          name: targetUser.name,
          email: targetUser.email,
          role: membership.role,
          joinedAt: membership.createdAt,
        },
      });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * PATCH /api/businesses/members/:memberId
 * Updates a team member's role within the business.
 */
router.patch(
  "/:memberId",
  roleMiddleware(MANAGE_ROLES),
  validateBody(updateMemberRoleSchema),
  async (req, res, next) => {
    try {
      const { memberId } = req.params;
      if (!isValidObjectId(memberId)) {
        throw new ServiceError(
          "Malformed member identifier provided.",
          "INVALID_MEMBER_ID",
          400
        );
      }

      const membership = await BusinessMembershipModel.findOne({
        _id: memberId,
        businessId: req.businessId,
      }).populate("userId", "name email");

      if (!membership) {
        throw new ServiceError(
          "Team member not found in this business.",
          "MEMBER_NOT_FOUND",
          404
        );
      }

      if (membership.role === "OWNER") {
        throw new ServiceError(
          "The OWNER role cannot be downgraded via member role update.",
          "OWNER_ROLE_IMMUTABLE",
          400
        );
      }

      if (req.body.role === "ADMIN" && req.role !== "OWNER") {
        throw new ServiceError(
          "Only a business OWNER can promote a member to ADMIN.",
          "INSUFFICIENT_ROLE_PERMISSIONS",
          403
        );
      }

      const previousRole = membership.role;
      membership.role = req.body.role;
      await membership.save();

      await recordAuditEvent({
        businessId: req.businessId,
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        action: "MEMBER_ROLE_UPDATED",
        entityType: "BusinessMembership",
        entityId: membership._id,
        metadata: {
          targetUserId: membership.userId ? String(membership.userId._id) : undefined,
          previousRole,
          newRole: membership.role,
        },
        req,
      });

      return res.status(200).json({
        message: "Member role updated successfully.",
        member: {
          id: membership._id,
          userId: membership.userId?._id,
          name: membership.userId?.name,
          email: membership.userId?.email,
          role: membership.role,
        },
      });
    } catch (err) {
      return next(err);
    }
  }
);

/**
 * DELETE /api/businesses/members/:memberId
 * Removes a member from the business (protects the last OWNER).
 */
router.delete(
  "/:memberId",
  roleMiddleware(MANAGE_ROLES),
  async (req, res, next) => {
    try {
      const { memberId } = req.params;
      if (!isValidObjectId(memberId)) {
        throw new ServiceError(
          "Malformed member identifier provided.",
          "INVALID_MEMBER_ID",
          400
        );
      }

      const membership = await BusinessMembershipModel.findOne({
        _id: memberId,
        businessId: req.businessId,
      });

      if (!membership) {
        throw new ServiceError(
          "Team member not found in this business.",
          "MEMBER_NOT_FOUND",
          404
        );
      }

      if (membership.role === "OWNER") {
        const ownerCount = await BusinessMembershipModel.countDocuments({
          businessId: req.businessId,
          role: "OWNER",
        });
        if (ownerCount <= 1) {
          throw new ServiceError(
            "Cannot remove the sole OWNER of the business.",
            "LAST_OWNER_CANNOT_BE_REMOVED",
            400
          );
        }
        if (req.role !== "OWNER") {
          throw new ServiceError(
            "Only an OWNER can remove another OWNER.",
            "INSUFFICIENT_ROLE_PERMISSIONS",
            403
          );
        }
      }

      await BusinessMembershipModel.deleteOne({ _id: membership._id });

      await recordAuditEvent({
        businessId: req.businessId,
        actorUserId: req.user.id,
        actorEmail: req.user.email,
        action: "MEMBER_REMOVED",
        entityType: "BusinessMembership",
        entityId: membership._id,
        metadata: {
          removedUserId: String(membership.userId),
          removedRole: membership.role,
        },
        req,
      });

      return res.status(200).json({
        message: "Team member removed successfully.",
        removedMemberId: String(membership._id),
      });
    } catch (err) {
      return next(err);
    }
  }
);

module.exports = router;
