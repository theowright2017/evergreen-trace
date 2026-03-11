import { evergreen } from "evergreen-sdk";
// 1. Standard Function Declaration
export async function authenticateUser(username) {
  return evergreen.__autoStep("authenticateUser", {
    file: "/Users/user/Desktop/coding-projects/backend/evergreen-trace/mock-backend/demo.js",
    line: 2
  }, async () => {
    // Simulate database delay to allow React to render the PENDING state over the websocket
    await new Promise(resolve => setTimeout(resolve, 250));
    return {
      id: 1,
      name: username
    };
  });
}

// 2. Arrow Function Expression (assigned to a variable)
export const fetchUserData = async user => {
  return evergreen.__autoStep("fetchUserData", {
    file: "/Users/user/Desktop/coding-projects/backend/evergreen-trace/mock-backend/demo.js",
    line: 9
  }, async () => {
    // Simulate network delay
    await new Promise(resolve => setTimeout(resolve, 500));
    return {
      data: "secret data for " + user.name
    };
  });
};

// 3. Standard Function Expression (assigned to a variable)
export const processRequest = async function () {
  return evergreen.__autoStep("processRequest", {
    file: "/Users/user/Desktop/coding-projects/backend/evergreen-trace/mock-backend/demo.js",
    line: 16
  }, async () => {
    const user = await authenticateUser("alice");
    const data = await fetchUserData(user);
    return data;
  });
};
// jjjsdfgergwrgrgdtt