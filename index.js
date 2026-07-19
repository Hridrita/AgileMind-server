const express = require("express");
const dotenv = require("dotenv");
const cors = require("cors");
const Groq = require("groq-sdk");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");


dotenv.config();
const app = express();

const verifyAuth = require("./middleware/verifyAuth");

app.use(
  cors({
    origin: process.env.FRONTEND_URL,
    credentials: true,
  }),
);
app.use(express.json());

const uri = process.env.MONGODB_URI;
const PORT = process.env.PORT || 5000;
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
const MODEL = "llama-3.3-70b-versatile";

let db;

// MongoDB Connection
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

async function connectDB() {
  try {
    await client.connect();
    db = client.db("AgileMind_AI");
    console.log("Connected to MongoDB!");

    await db.createCollection("users");
    await db.createCollection("projects");
    await db.createCollection("items");
    await db.createCollection("sprints");
    await db.createCollection("tasks");

    await db
      .collection("items")
      .createIndex({ title: "text", description: "text" });
    await db.collection("users").createIndex({ email: 1 }, { unique: true });

    console.log("Collections and indexes created!");
  } catch (err) {
    console.error("MongoDB connection error:", err);
  }
}

connectDB();

app.use(async (req, res, next) => {
  if (!db) {
    try {
      await client.connect();
      db = client.db("AgileMind_AI");
      console.log("Lazy connected to MongoDB!");
    } catch (err) {
      console.error("MongoDB lazy connection error:", err);
      return res.status(500).json({ error: "Database connection failed" });
    }
  }
  next();
});

app.get("/", (req, res) => {
  res.send("AgileMind AI Server is running!");
});

// ==================== ITEMS CRUD OPERATIONS ====================

app.get("/api/items", async (req, res) => {
  try {
    const {
      search,
      framework,
      minPoints,
      maxPoints,
      sort,
      page = 1,
      limit = 8,
    } = req.query;
    
    const filter = {};
    
    // Search by title or description (case insensitive)
    if (search) {
      filter.$or = [
        { title: { $regex: search, $options: 'i' } },
        { shortDescription: { $regex: search, $options: 'i' } },
        { fullDescription: { $regex: search, $options: 'i' } }
      ];
    }
    
    // Framework filter
    if (framework && framework !== 'all') {
      filter.framework = framework;
    }
    
    // Story Points range
    if (minPoints || maxPoints) {
      filter.storyPoints = {};
      if (minPoints) filter.storyPoints.$gte = parseInt(minPoints);
      if (maxPoints) filter.storyPoints.$lte = parseInt(maxPoints);
    }

    // Sorting
    let sortOption = {};
    switch (sort) {
      case 'newest':
        sortOption = { createdAt: -1 };
        break;
      case 'points-asc':
        sortOption = { storyPoints: 1 };
        break;
      case 'points-desc':
        sortOption = { storyPoints: -1 };
        break;
      case 'progress':
        sortOption = { progress: -1 };
        break;
      case 'members':
        sortOption = { teamSize: -1 };
        break;
      default:
        sortOption = { createdAt: -1 };
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    
    const items = await db
      .collection("items")
      .find(filter)
      .sort(sortOption)
      .skip(skip)
      .limit(parseInt(limit))
      .toArray();
      
    const total = await db.collection("items").countDocuments(filter);
    
    res.json({
      items,
      total,
      page: parseInt(page),
      totalPages: Math.ceil(total / parseInt(limit)),
    });
  } catch (error) {
    console.error("Error fetching items:", error);
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/items/:id",verifyAuth, async (req, res) => {
    res.set("Cache-Control", "no-store");
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id))
      return res.status(400).json({ error: "Invalid item ID" });
    const item = await db
      .collection("items")
      .findOne({ _id: new ObjectId(id) });
    if (!item) return res.status(404).json({ error: "Item not found" });
    res.json(item);
  } catch (error) {
    console.error("Error fetching item:", error);
    res.status(500).json({ error: error.message });
  }
});

app.post("/api/items",verifyAuth, async (req, res) => {
  try {
    const {
      title,
      shortDescription,
      fullDescription,
      price,
      category,
      imageUrl,
      rating = 0,
      location = "Online",
      progress = 0, 
      storyPoints = 0, 
      framework = "Scrum", 
      teamSize = 3,
      members = [],
      createdBy
    } = req.body;

    if (
      !title ||
      !shortDescription ||
      !fullDescription ||
      !price ||
      !category
    ) {
      return res.status(400).json({
        error:
          "Please provide all required fields: title, shortDescription, fullDescription, price, category",
      });
    }

    const newItem = {
      title,
      shortDescription,
      fullDescription,
      price: parseFloat(price),
      category,
      imageUrl:
        imageUrl ||
        "https://via.placeholder.com/300x200/4F46E5/FFFFFF?text=AgileMind",
      rating: parseFloat(rating) || 0,
      location: location || "Online",
      progress: parseInt(progress) || 0,
      storyPoints: parseInt(storyPoints) || 0,
      framework: framework || "Scrum",
      teamSize: parseInt(teamSize) || 3,
      members: members || [],
       createdBy: createdBy || null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await db.collection("items").insertOne(newItem);

    res.status(201).json({
      message: "Item created successfully",
      item: { ...newItem, _id: result.insertedId },
    });
  } catch (error) {
    console.error("Error creating item:", error);
    res.status(500).json({ error: error.message });
  }
});

app.put("/api/items/:id",verifyAuth, async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid item ID" });
    }

    const {
      title,
      shortDescription,
      fullDescription,
      price,
      category,
      imageUrl,
      rating,
      location,
      progress,
      storyPoints,
      framework,
      teamSize,
      members,
    } = req.body;

    // Calculate teamSize from members array if provided
    let finalTeamSize = teamSize;
    let finalMembers = members || [];

    // If members array is provided, calculate size from it
    if (members && Array.isArray(members)) {
      finalTeamSize = members.length;
      finalMembers = members;
    } else if (teamSize !== undefined) {
      finalTeamSize = parseInt(teamSize) || 0;
    }

    const updateData = {
      title,
      shortDescription,
      fullDescription,
      price: parseFloat(price),
      category,
      imageUrl: imageUrl || "https://via.placeholder.com/300x200/4F46E5/FFFFFF?text=AgileMind",
      rating: parseFloat(rating) || 0,
      location: location || "Online",
      progress: parseInt(progress) || 0,
      storyPoints: parseInt(storyPoints) || 0,
      framework: framework || "Scrum",
      teamSize: finalTeamSize,
      members: finalMembers,
      updatedAt: new Date(),
    };

    // Remove undefined fields
    Object.keys(updateData).forEach(key => {
      if (updateData[key] === undefined) delete updateData[key];
    });

    const result = await db
      .collection("items")
      .updateOne({ _id: new ObjectId(id) }, { $set: updateData });

    if (result.matchedCount === 0) {
      return res.status(404).json({ error: "Item not found" });
    }

    res.json({
      message: "Item updated successfully",
      item: { ...updateData, _id: id },
    });
  } catch (error) {
    console.error("Error updating item:", error);
    res.status(500).json({ error: error.message });
  }
});

app.delete("/api/items/:id",verifyAuth, async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id))
      return res.status(400).json({ error: "Invalid item ID" });
    const result = await db
      .collection("items")
      .deleteOne({ _id: new ObjectId(id) });
    if (result.deletedCount === 0)
      return res.status(404).json({ error: "Item not found" });
    res.json({ message: "Item deleted successfully" });
  } catch (error) {
    console.error("Error deleting item:", error);
    res.status(500).json({ error: error.message });
  }
});

// ==================== AI ENDPOINTS ====================

// AI Content Generator
app.post("/api/ai/generate-content",verifyAuth, async (req, res) => {
  try {
    const { topic, type = "description", length = "medium" } = req.body;

    if (!topic) {
      return res.status(400).json({ error: "Topic is required" });
    }

    const lengthGuide = {
      short: "2-3 sentences",
      medium: "1-2 paragraphs",
      long: "3-4 detailed paragraphs",
    };

    const completion = await groq.chat.completions.create({
      model: MODEL,
      messages: [
        {
          role: "system",
          content: `You are a content generation agent for a project management app.
Think step-by-step first (audience, tone, key selling points), then write.
Respond ONLY in valid JSON, no markdown, with this exact shape:
{
  "reasoning": "1-2 sentence internal reasoning about audience/angle",
  "title": "short catchy title",
  "description": "the generated ${type}, length: ${lengthGuide[length]}",
  "tags": ["tag1","tag2","tag3"]
}`,
        },
        { role: "user", content: `Topic: ${topic}` },
      ],
      temperature: 0.7,
      response_format: { type: "json_object" },
    });

    const content = JSON.parse(completion.choices[0].message.content);
    res.json({ ...content, length });
  } catch (error) {
    console.error("Error generating content:", error);
    res.status(500).json({ error: error.message });
  }
});

// AI Agile Story Generator (feature request -> user story + task breakdown)
app.post("/api/ai/generate-story",verifyAuth, async (req, res) => {
  try {
    const { featureRequest, userId } = req.body;

    if (!featureRequest) {
      return res.status(400).json({ error: "featureRequest is required" });
    }

    let pastContext = "";
    if (userId) {
      const history = await db
        .collection("storyHistory")
        .find({ userId })
        .sort({ createdAt: -1 })
        .limit(3)
        .toArray();
      if (history.length > 0) {
        pastContext = `\nUser's recent past requests (for context/consistency, don't repeat): ${history
          .map((h) => h.featureRequest)
          .join("; ")}`;
      }
    }

    const completion = await groq.chat.completions.create({
      model: MODEL,
      messages: [
        {
          role: "system",
          content: `You are an Agile project management AI agent embedded in AgileMind.
Given a one-line feature request from a project manager, do the following:
1. Write a proper Agile user story: "As a [user], I want..., so that..."
2. Break it down into 3-6 concrete tasks.
3. For each task assign: title, category (one of: Frontend, Backend, Auth, Database, Testing, DevOps),
   priority (High, Medium, Low), and estimatedHours (number).
   Use the user's past requests (if given) to keep tone/scope consistent with their project style.${pastContext}

Respond ONLY in valid JSON, no markdown, exact shape:
{
  "userStory": "As a ... I want ... so that ...",
  "tasks": [
    { "title": "...", "category": "...", "priority": "High|Medium|Low", "estimatedHours": 0 }
  ]
}`,
        },
        { role: "user", content: `Feature request: ${featureRequest}` },
      ],
      temperature: 0.5,
      response_format: { type: "json_object" },
    });

    const result = JSON.parse(completion.choices[0].message.content);
    if (userId) {
      await db.collection("storyHistory").insertOne({
        userId,
        featureRequest,
        story: result,
        createdAt: new Date(),
      });
    }
    res.json(result);
  } catch (error) {
    console.error("Error generating story:", error);
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/ai/story-history/:userId",verifyAuth, async (req, res) => {
  try {
    const { userId } = req.params;
    const history = await db
      .collection("storyHistory")
      .find({ userId })
      .sort({ createdAt: -1 })
      .limit(10)
      .toArray();
    res.json(history);
  } catch (error) {
    console.error("Error fetching story history:", error);
    res.status(500).json({ error: error.message });
  }
});


app.post("/api/ai/refine-story",verifyAuth, async (req, res) => {
  try {
    const { featureRequest, previousStory, feedback } = req.body;

    if (!previousStory || !feedback) {
      return res.status(400).json({ error: "previousStory and feedback are required" });
    }

    const completion = await groq.chat.completions.create({
      model: MODEL,
      messages: [
        {
          role: "system",
          content: `You are an Agile project management AI agent embedded in AgileMind.
You previously generated this story+tasks: ${JSON.stringify(previousStory)}
The user gave this feedback to refine it: "${feedback}"
Regenerate an improved version applying the feedback. Keep same JSON shape:
{
  "userStory": "As a ... I want ... so that ...",
  "tasks": [
    { "title": "...", "category": "Frontend|Backend|Auth|Database|Testing|DevOps", "priority": "High|Medium|Low", "estimatedHours": 0 }
  ]
}
Respond ONLY in valid JSON, no markdown.`,
        },
        { role: "user", content: `Original feature request: ${featureRequest || "N/A"}` },
      ],
      temperature: 0.5,
      response_format: { type: "json_object" },
    });

    const result = JSON.parse(completion.choices[0].message.content);
    res.json(result);
  } catch (error) {
    console.error("Error refining story:", error);
    res.status(500).json({ error: error.message });
  }
});

// ==================== STATISTICS ENDPOINTS ====================

app.get("/api/stats", async (req, res) => {
  try {
    const totalItems = await db.collection("items").countDocuments();
    const categories = await db.collection("items").distinct("category");

    const categoryStats = await Promise.all(
      categories.map(async (cat) => {
        const count = await db
          .collection("items")
          .countDocuments({ category: cat });
        return { category: cat, count };
      }),
    );

    res.json({
      totalItems,
      categories: categoryStats,
      averageRating: 4.2,
      totalUsers: 1250,
    });
  } catch (error) {
    console.error("Error fetching stats:", error);
    res.status(500).json({ error: error.message });
  }
});

// AI Expand Description (short -> full)
app.post("/api/ai/expand-description",verifyAuth, async (req, res) => {
  try {
    const { title, shortDescription, framework } = req.body;

    if (!shortDescription) {
      return res.status(400).json({ error: "shortDescription is required" });
    }

    const completion = await groq.chat.completions.create({
      model: MODEL,
      messages: [
        {
          role: "system",
          content: `You are a project documentation agent. Expand a short project description
into a detailed, professional full description (3-5 sentences) suitable for a project management
tool. Keep it clear, avoid fluff, mention scope/goal/approach if relevant.
Respond ONLY in valid JSON: { "fullDescription": "..." }`,
        },
        {
          role: "user",
          content: `Project title: ${title || "Untitled"}\nFramework: ${framework || "N/A"}\nShort description: ${shortDescription}`,
        },
      ],
      temperature: 0.6,
      response_format: { type: "json_object" },
    });

    const result = JSON.parse(completion.choices[0].message.content);
    res.json(result);
  } catch (error) {
    console.error("Error expanding description:", error);
    res.status(500).json({ error: error.message });
  }
});

// AI Story Point Estimator (bonus agentic feature)
app.post("/api/ai/estimate-points",verifyAuth, async (req, res) => {
  try {
    const { title, shortDescription, fullDescription } = req.body;

    if (!shortDescription && !fullDescription) {
      return res.status(400).json({ error: "Description is required" });
    }

    const completion = await groq.chat.completions.create({
      model: MODEL,
      messages: [
        {
          role: "system",
          content: `You are an Agile estimation agent. Based on the project description, estimate
Fibonacci story points (1, 2, 3, 5, 8, 13, 21) reflecting complexity and effort.
Respond ONLY in valid JSON: { "storyPoints": number, "reasoning": "1-2 sentence justification" }`,
        },
        {
          role: "user",
          content: `Title: ${title || "Untitled"}\nDescription: ${fullDescription || shortDescription}`,
        },
      ],
      temperature: 0.3,
      response_format: { type: "json_object" },
    });

    const result = JSON.parse(completion.choices[0].message.content);
    res.json(result);
  } catch (error) {
    console.error("Error estimating points:", error);
    res.status(500).json({ error: error.message });
  }
});

// ==================== TASK SCHEMA ====================


// ==================== TASK CRUD OPERATIONS ====================

// Get all tasks for a project
app.get("/api/projects/:projectId/tasks",verifyAuth, async (req, res) => {
    res.set("Cache-Control", "no-store");
  try {
    const { projectId } = req.params;
    if (!ObjectId.isValid(projectId)) {
      return res.status(400).json({ error: "Invalid project ID" });
    }

    const tasks = await db
      .collection("tasks")
      .find({ projectId: projectId })
      .sort({ createdAt: -1 })
      .toArray();

    res.json(tasks);
  } catch (error) {
    console.error("Error fetching tasks:", error);
    res.status(500).json({ error: error.message });
  }
});

// Create new task
// Create new task
app.post("/api/tasks",verifyAuth, async (req, res) => {
  try {
    const {
      title,
      description,
      projectId,
      assignee,
      priority = "medium",
      status = "todo",
      storyPoints = 0,
      dueDate,
      tags = [],
      creatorId, // ← real user id from session
      creatorEmail, // ← real email from session
      creatorName, // ← for display
    } = req.body;

    if (!title || !projectId) {
      return res
        .status(400)
        .json({ error: "Title and projectId are required" });
    }
    if (!creatorId) {
      return res.status(400).json({ error: "creatorId is required" });
    }
    if (!ObjectId.isValid(projectId)) {
      return res.status(400).json({ error: "Invalid project ID" });
    }

    const project = await db
      .collection("items")
      .findOne({ _id: new ObjectId(projectId) });
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }

    const newTask = {
      title,
      description: description || "",
      projectId,
      assignee: assignee || null,
      priority,
      status,
      storyPoints: parseInt(storyPoints) || 0,
      dueDate: dueDate ? new Date(dueDate) : null,
      tags: tags || [],
      creatorId, // ← store real id
      creatorEmail: creatorEmail || null,
      createdBy: creatorName || creatorEmail || "Unknown", // display name
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await db.collection("tasks").insertOne(newTask);
    const allTasks = await db.collection("tasks").find({ projectId }).toArray();
    const totalTasks = allTasks.length;
    const doneTasks = allTasks.filter((t) => t.status === "done").length;
    const newProgress =
      totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

    await db
      .collection("items")
      .updateOne(
        { _id: new ObjectId(projectId) },
        { $set: { progress: newProgress } },
      );
    res.status(201).json({
      message: "Task created successfully",
      task: { ...newTask, _id: result.insertedId },
    });
  } catch (error) {
    console.error("Error creating task:", error);
    res.status(500).json({ error: error.message });
  }
});

// Update task — check ownership
// Update task — check ownership for edit, and assignee for status change
app.put("/api/tasks/:id",verifyAuth, async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid task ID" });
    }

    const {
      requesterId,
      title,
      description,
      assignee,
      priority,
      status,
      storyPoints,
      dueDate,
      tags,
    } = req.body;

    const task = await db
      .collection("tasks")
      .findOne({ _id: new ObjectId(id) });
    if (!task) return res.status(404).json({ error: "Task not found" });

    // Check if this is only a status change
    const isOnlyStatusChange = Object.keys(req.body).every((k) =>
      ["status", "requesterId"].includes(k),
    );

    if (isOnlyStatusChange) {
      // Status change: only assignee can change status
      if (task.assignee !== requesterId) {
        return res
          .status(403)
          .json({ error: "Only the assigned person can change task status" });
      }
    } else {
      // Full edit: only creator can edit
      if (task.creatorId !== requesterId) {
        return res
          .status(403)
          .json({ error: "Only the task creator can edit this task" });
      }
    }

    const updateData = {
      title,
      description,
      assignee,
      priority,
      status,
      storyPoints: parseInt(storyPoints) || 0,
      dueDate: dueDate ? new Date(dueDate) : null,
      tags: tags || [],
      updatedAt: new Date(),
    };

    Object.keys(updateData).forEach((key) => {
      if (updateData[key] === undefined) delete updateData[key];
    });

    await db
      .collection("tasks")
      .updateOne({ _id: new ObjectId(id) }, { $set: updateData });
      
    const allProjectTasks = await db
      .collection("tasks")
      .find({ projectId: task.projectId })
      .toArray();
    const totalTasks = allProjectTasks.length;
    const doneTasks = allProjectTasks.filter((t) =>
      t._id.toString() === id
        ? updateData.status === "done"
        : t.status === "done",
    ).length;
    const newProgress =
      totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

    await db
      .collection("items")
      .updateOne(
        { _id: new ObjectId(task.projectId) },
        { $set: { progress: newProgress } },
      );
    res.json({ message: "Task updated successfully" });
  } catch (error) {
    console.error("Error updating task:", error);
    res.status(500).json({ error: error.message });
  }
});

// Delete task — check ownership
app.delete("/api/tasks/:id",verifyAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { requesterId } = req.query; // sent as ?requesterId=xxx

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid task ID" });
    }

    const task = await db
      .collection("tasks")
      .findOne({ _id: new ObjectId(id) });
    if (!task) return res.status(404).json({ error: "Task not found" });

    if (task.creatorId !== requesterId) {
      return res
        .status(403)
        .json({ error: "Only the task creator can delete this task" });
    }

    await db.collection("tasks").deleteOne({ _id: new ObjectId(id) });
    const remainingTasks = await db
      .collection("tasks")
      .find({ projectId: task.projectId })
      .toArray();
    const totalTasks = remainingTasks.length;
    const doneTasks = remainingTasks.filter((t) => t.status === "done").length;
    const newProgress =
      totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;

    await db
      .collection("items")
      .updateOne(
        { _id: new ObjectId(task.projectId) },
        { $set: { progress: newProgress } },
      );
    res.json({ message: "Task deleted successfully" });
  } catch (error) {
    console.error("Error deleting task:", error);
    res.status(500).json({ error: error.message });
  }
});




// ==================== USER SPECIFIC ITEMS ====================

// Get items created by a specific user
app.get("/api/items/user/:userId", verifyAuth, async (req, res) => {
  try {
    const { userId } = req.params;
    
    if (!userId) {
      return res.status(400).json({ error: "User ID is required" });
    }

    // Find items where the creator matches the userId
    // Assuming items have a 'createdBy' or 'userId' field
    const items = await db
      .collection("items")
      .find({ createdBy: userId })
      .sort({ createdAt: -1 })
      .toArray();

    res.json(items);
  } catch (error) {
    console.error("Error fetching user items:", error);
    res.status(500).json({ error: error.message });
  }
});

// Update item with user verification
app.put("/api/items/:id",verifyAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { userId } = req.query; // Get userId from query params
    
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid item ID" });
    }

    // Check if item exists and belongs to user
    const existingItem = await db.collection("items").findOne({ _id: new ObjectId(id) });
    if (!existingItem) {
      return res.status(404).json({ error: "Item not found" });
    }

    // Check if user owns this item
    if (existingItem.createdBy !== userId) {
      return res.status(403).json({ error: "You don't have permission to edit this project" });
    }

    const {
      title,
      shortDescription,
      fullDescription,
      price,
      category,
      imageUrl,
      rating,
      location,
      progress,
      storyPoints,
      framework,
      teamSize,
      members,
    } = req.body;

    // Calculate teamSize from members array if provided
    let finalTeamSize = teamSize;
    let finalMembers = members || [];

    if (members && Array.isArray(members)) {
      finalTeamSize = members.length;
      finalMembers = members;
    } else if (teamSize !== undefined) {
      finalTeamSize = parseInt(teamSize) || 0;
    }

    const updateData = {
      title,
      shortDescription,
      fullDescription,
      price: parseFloat(price),
      category,
      imageUrl: imageUrl || "https://via.placeholder.com/300x200/4F46E5/FFFFFF?text=AgileMind",
      rating: parseFloat(rating) || 0,
      location: location || "Online",
      progress: parseInt(progress) || 0,
      storyPoints: parseInt(storyPoints) || 0,
      framework: framework || "Scrum",
      teamSize: finalTeamSize,
      members: finalMembers,
      updatedAt: new Date(),
    };

    Object.keys(updateData).forEach(key => {
      if (updateData[key] === undefined) delete updateData[key];
    });

    const result = await db
      .collection("items")
      .updateOne({ _id: new ObjectId(id) }, { $set: updateData });

    if (result.matchedCount === 0) {
      return res.status(404).json({ error: "Item not found" });
    }

    res.json({
      message: "Item updated successfully",
      item: { ...updateData, _id: id },
    });
  } catch (error) {
    console.error("Error updating item:", error);
    res.status(500).json({ error: error.message });
  }
});

// Delete item with user verification
app.delete("/api/items/:id",verifyAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { userId } = req.query;
    
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid item ID" });
    }

    // Check if item exists and belongs to user
    const existingItem = await db.collection("items").findOne({ _id: new ObjectId(id) });
    if (!existingItem) {
      return res.status(404).json({ error: "Item not found" });
    }

    // Check if user owns this item
    if (existingItem.createdBy !== userId) {
      return res.status(403).json({ error: "You don't have permission to delete this project" });
    }

    const result = await db
      .collection("items")
      .deleteOne({ _id: new ObjectId(id) });
      
    if (result.deletedCount === 0) {
      return res.status(404).json({ error: "Item not found" });
    }
    
    res.json({ message: "Item deleted successfully" });
  } catch (error) {
    console.error("Error deleting item:", error);
    res.status(500).json({ error: error.message });
  }
});








app.listen(PORT, () => {
  console.log(`🚀 Server is running on port ${PORT}`);
});

module.exports = app;
