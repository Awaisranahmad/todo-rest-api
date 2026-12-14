// controllers/todoController.js

const Todo = require("../models/Todo");
const asyncHandler = require("../utils/asyncHandler");

// Build a 400 error the centralized error middleware can answer as JSON.
function badRequest(message) {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
}

// Validate the fields a client may send and return only the clean ones.
// Types are checked here, before Mongoose sees the data, so that:
//   - completed: "false" (a string) cannot become true by truthiness,
//   - an object/array title (e.g. {"$gt": ""}) never reaches the query layer,
//   - a whitespace-only title/description is rejected, not stored blank.
// Length rules stay in the Mongoose schema (title >= 3, description >= 5).
// With requireAll (POST) title and description must both be present; without
// it (PUT) any subset is fine, but at least one field must be sent.
function validateTodoFields(body, { requireAll }) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw badRequest("Request body must be a JSON object");
  }

  const fields = {};
  for (const name of ["title", "description"]) {
    if (body[name] === undefined) {
      if (requireAll) throw badRequest("Title and description are required");
      continue;
    }
    if (typeof body[name] !== "string" || body[name].trim() === "") {
      throw badRequest(
        requireAll
          ? "Title and description are required"
          : `${name} must be a non-empty string`
      );
    }
    fields[name] = body[name].trim();
  }

  if (body.completed !== undefined) {
    if (typeof body.completed !== "boolean") {
      throw badRequest("completed must be true or false");
    }
    fields.completed = body.completed;
  }

  if (!requireAll && Object.keys(fields).length === 0) {
    throw badRequest(
      "At least one of title, description or completed is required"
    );
  }
  return fields;
}

// 1. POST /todos - Naya todo banana
exports.createTodo = asyncHandler(async (req, res) => {
  const fields = validateTodoFields(req.body, { requireAll: true });

  const newTodo = new Todo({
    title: fields.title,
    description: fields.description,
    completed: fields.completed ?? false,
  });

  await newTodo.save();

  res.status(201).json({
    success: true,
    message: "Todo created successfully",
    data: newTodo,
  });
});

// 2. GET /todos
exports.getAllTodos =asyncHandler(async (req,res)=>{
  const todos = await Todo.find().sort({createdAt:-1});
  res.status(200).json({
    success:true,
    count:todos.length,
    data:todos
  });
});

// day 3
exports.getTodoById =asyncHandler( async (req, res) => {
const todo =await Todo.findById(req.params.id);
  if(!todo){
    res.status(404);
    throw new Error('Todo id not found')


}
res.status(200).json({
  success:true,
  data:todo
})
});

// put data by id

exports.updateTodo = asyncHandler(async (req, res) => {
  // Only the fields actually sent are updated; an empty body is a 400
  // instead of a misleading 200 "Todo updated successfully".
  const fields = validateTodoFields(req.body, { requireAll: false });
   const updatedTodo = await Todo.findByIdAndUpdate(
        req.params.id,
        fields,
        { new: true, runValidators: true }
    );

    if (!updatedTodo) {
        res.status(404);
        throw new Error(`Todo with ID ${req.params.id} not found`);
    }

    res.status(200).json({
        success: true,
        message: 'Todo updated successfully',
        data: updatedTodo
    });
});

// delete by id

exports.deleteTodo = asyncHandler(async (req, res) => {
    const deletedTodo = await Todo.findByIdAndDelete(req.params.id);

    if (!deletedTodo) {
        res.status(404);
        throw new Error(`Todo with ID ${req.params.id} not found`);
    }

    res.status(200).json({
        success: true,
        message: 'Todo deleted successfully',
        data: deletedTodo
    });
});
